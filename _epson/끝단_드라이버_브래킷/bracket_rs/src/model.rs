//! 로봇 끝단 드라이버 브래킷 (EPSON T6-B602S) — 모델 정의. model.py 를 옮긴 것.
//! 단위 mm, Z 위, X 드라이버 쪽, +Y D컷 쪽. 치수와 품번·색·밀도는 파이썬 판과 같다.
use crate::brep::{add, mul, neg, perp, LoopSpec, Seg, Solid, Surf};
use crate::raster::{cross, sub, unit, V3};

pub const L: f64 = 218.0; // 축–드라이버 중심거리 (끝 구멍 여유 12 가정)
pub const E_END: f64 = 12.0; // 판 끝 ~ 첫 구멍 중심 (가정)
pub const GAP: f64 = 2.0; // 블록 사이 틈
pub const BW: f64 = 74.0;
pub const BT: f64 = 28.0;
pub const BH: f64 = 30.0;
pub const PITCH: f64 = 58.0;
pub const R_BORE: f64 = 10.15;

const X: V3 = [1.0, 0.0, 0.0];
const Y: V3 = [0.0, 1.0, 0.0];
const Z: V3 = [0.0, 0.0, 1.0];

/// 위치 (돌림 3×3 + 옮김). 90°·180° 돌림은 0, ±1 로만 적어 오차가 없다.
#[derive(Clone, Copy, Debug)]
pub struct Mat { pub r: [[f64; 3]; 3], pub t: V3 }
impl Mat {
    pub const ID: Mat = Mat { r: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]], t: [0.0, 0.0, 0.0] };
    pub fn t(x: f64, y: f64, z: f64) -> Mat { Mat { t: [x, y, z], ..Mat::ID } }
    /// 부품 +Z → 조립 +Y (X 축 둘레 −90°)
    pub const TO_PY: Mat = Mat { r: [[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, -1.0, 0.0]], t: [0.0, 0.0, 0.0] };
    /// 부품 +Z → 조립 −Y (X 축 둘레 +90°)
    pub const TO_NY: Mat = Mat { r: [[1.0, 0.0, 0.0], [0.0, 0.0, -1.0], [0.0, 1.0, 0.0]], t: [0.0, 0.0, 0.0] };
    /// Z 축 둘레 180°
    pub const FLIP: Mat = Mat { r: [[-1.0, 0.0, 0.0], [0.0, -1.0, 0.0], [0.0, 0.0, 1.0]], t: [0.0, 0.0, 0.0] };
    pub fn apply(&self, p: V3) -> V3 {
        [0, 1, 2].map(|i| self.r[i][0] * p[0] + self.r[i][1] * p[1] + self.r[i][2] * p[2] + self.t[i])
    }
    /// self 뒤에 o 를 먼저 적용 (self * o)
    pub fn then(&self, o: &Mat) -> Mat {
        let mut r = [[0.0; 3]; 3];
        for i in 0..3 { for j in 0..3 { r[i][j] = (0..3).map(|k| self.r[i][k] * o.r[k][j]).sum(); } }
        Mat { r, t: self.apply(o.t) }
    }
    pub fn col(&self, j: usize) -> V3 { [self.r[0][j], self.r[1][j], self.r[2][j]] }
}

// ───────────── 형상 만드는 도구 ─────────────

/// 2D 단면의 한 변: 직선 또는 원호(중심, 반시계 여부)
#[derive(Clone, Copy)]
pub enum S2 { Line, Arc { c: (f64, f64), ccw: bool } }
pub type Prof = Vec<((f64, f64), S2)>;

#[allow(dead_code)]
pub struct Prism { pub bottom: usize, pub top: usize, pub sides: Vec<usize>, pub hole_sides: Vec<Vec<usize>> }

fn area2(p: &Prof) -> f64 {
    // 원호는 방향만 보면 되므로 가운데 점을 하나 넣어 넓이의 부호를 잡는다
    let mut pts: Vec<(f64, f64)> = vec![];
    for i in 0..p.len() {
        let (a, s) = p[i];
        let b = p[(i + 1) % p.len()].0;
        pts.push(a);
        if let S2::Arc { c, ccw } = s {
            let (a0, a1) = ((a.1 - c.1).atan2(a.0 - c.0), (b.1 - c.1).atan2(b.0 - c.0));
            let mut d = a1 - a0;
            if ccw { while d <= 0.0 { d += std::f64::consts::TAU; } } else { while d >= 0.0 { d -= std::f64::consts::TAU; } }
            let r = ((a.0 - c.0).powi(2) + (a.1 - c.1).powi(2)).sqrt();
            let m = a0 + d / 2.0;
            pts.push((c.0 + r * m.cos(), c.1 + r * m.sin()));
        }
    }
    (0..pts.len()).map(|i| { let (a, b) = (pts[i], pts[(i + 1) % pts.len()]); a.0 * b.1 - b.0 * a.1 }).sum::<f64>() / 2.0
}

/// 단면(바깥 고리 + 구멍)을 W = U×V 방향으로 h 만큼 밀어낸 기둥.
pub fn prism(s: &mut Solid, o: V3, u: V3, v: V3, h: f64, outer: &Prof, holes: &[Prof]) -> Result<Prism, String> {
    let w = cross(u, v);
    let p3 = |p: (f64, f64), z: f64| add(add(o, add(mul(u, p.0), mul(v, p.1))), mul(w, z));
    let lp = |pr: &Prof, z: f64| -> LoopSpec {
        pr.iter().map(|&(p, sg)| (p3(p, z), match sg { S2::Line => Seg::Line, S2::Arc { c, ccw } => Seg::Arc { c: p3(c, z), axis: if ccw { w } else { neg(w) } } })).collect()
    };
    let mut all: Vec<&Prof> = vec![outer];
    all.extend(holes.iter());
    let bottom = s.add_face(Surf::Plane { o, n: neg(w), ex: u }, all.iter().map(|p| lp(p, 0.0)).collect())?;
    let top = s.add_face(Surf::Plane { o: p3((0.0, 0.0), h), n: w, ex: u }, all.iter().map(|p| lp(p, h)).collect())?;
    let mut res = Prism { bottom, top, sides: vec![], hole_sides: vec![] };
    for (pi, pr) in all.iter().enumerate() {
        // 재료가 진행 방향의 왼쪽에 있는가 (바깥 고리가 반시계, 구멍이 시계이면 참)
        let left = (area2(pr) > 0.0) == (pi == 0);
        let mut ids = vec![];
        for i in 0..pr.len() {
            let (a, sg) = pr[i];
            let b = pr[(i + 1) % pr.len()].0;
            let (a0, b0, a1, b1) = (p3(a, 0.0), p3(b, 0.0), p3(a, h), p3(b, h));
            let f = match sg {
                S2::Line => {
                    let d = unit(sub(b0, a0));
                    let n = cross(d, w);
                    s.add_face(Surf::Plane { o: a0, n: if left { n } else { neg(n) }, ex: d }, vec![vec![(a0, Seg::Line), (b0, Seg::Line), (b1, Seg::Line), (a1, Seg::Line)]])?
                }
                S2::Arc { c, ccw } => {
                    let (c0, c1) = (p3(c, 0.0), p3(c, h));
                    let ax = if ccw { w } else { neg(w) };
                    let r = crate::raster::norm(sub(a0, c0));
                    s.add_face(Surf::Cyl { o: c0, axis: w, ex: unit(sub(a0, c0)), r, out: ccw == left }, vec![vec![(a0, Seg::Arc { c: c0, axis: ax }), (b0, Seg::Line), (b1, Seg::Arc { c: c1, axis: neg(ax) }), (a1, Seg::Line)]])?
                }
            };
            ids.push(f);
        }
        if pi == 0 { res.sides = ids } else { res.hole_sides.push(ids) }
    }
    Ok(res)
}

fn rect(x0: f64, y0: f64, x1: f64, y1: f64) -> Prof {
    vec![((x0, y0), S2::Line), ((x1, y0), S2::Line), ((x1, y1), S2::Line), ((x0, y1), S2::Line)]
}
/// 원 (두 반원으로). ccw = false 면 구멍용.
fn circ(c: (f64, f64), r: f64, ccw: bool) -> Prof {
    vec![((c.0 + r, c.1), S2::Arc { c, ccw }), ((c.0 - r, c.1), S2::Arc { c, ccw })]
}
/// 3D 원 고리 (두 반원). e 는 축에 수직인 단위 벡터.
fn circ3(c: V3, axis: V3, r: f64, e: V3) -> LoopSpec {
    vec![(add(c, mul(e, r)), Seg::Arc { c, axis }), (sub(c, mul(e, r)), Seg::Arc { c, axis })]
}

/// 평면 면 fa (점 pa) 에서 평면 면 fb (점 pb) 까지 뚫린 둥근 구멍. 구멍 벽은 반원통 두 장.
pub fn drill(s: &mut Solid, fa: usize, fb: usize, pa: V3, pb: V3, r: f64) -> Result<(), String> {
    let d = unit(sub(pb, pa));
    let e = perp(d);
    s.add_loop(fa, &circ3(pa, d, r, e))?;
    s.add_loop(fb, &circ3(pb, d, r, e))?;
    hole_wall(s, pa, pb, r, e)
}
/// pa → pb 구멍 벽 (양 끝이 원인 경우)
fn hole_wall(s: &mut Solid, pa: V3, pb: V3, r: f64, e: V3) -> Result<(), String> {
    let d = unit(sub(pb, pa));
    let (p0, p1, q0, q1) = (add(pa, mul(e, r)), sub(pa, mul(e, r)), add(pb, mul(e, r)), sub(pb, mul(e, r)));
    let sf = Surf::Cyl { o: pa, axis: d, ex: e, r, out: false };
    s.add_face(sf.clone(), vec![vec![(p0, Seg::Arc { c: pa, axis: d }), (p1, Seg::Line), (q1, Seg::Arc { c: pb, axis: neg(d) }), (q0, Seg::Line)]])?;
    s.add_face(sf, vec![vec![(p1, Seg::Arc { c: pa, axis: d }), (p0, Seg::Line), (q0, Seg::Arc { c: pb, axis: neg(d) }), (q1, Seg::Line)]])?;
    Ok(())
}

pub struct Stack { /// 구간마다 바깥 원통 면 두 장 (ex 쪽에서 반시계로 앞 반, 뒤 반)
    pub walls: Vec<[usize; 2]> }

/// 한 축 위에 원통을 쌓은 회전체. segs = (반지름, z0, z1) 을 아래부터, bore = 속구멍 반지름(0 이면 없음).
pub fn stack(s: &mut Solid, o: V3, axis: V3, ex: V3, segs: &[(f64, f64, f64)], bore: f64) -> Result<Stack, String> {
    let at = |z: f64| add(o, mul(axis, z));
    let ring = |s: &mut Solid, z: f64, r_in: f64, r_out: f64, up: bool| -> Result<usize, String> {
        let mut loops = vec![circ3(at(z), axis, r_out, ex)];
        if r_in > 0.0 { loops.push(circ3(at(z), axis, r_in, ex)); }
        s.add_face(Surf::Plane { o: at(z), n: if up { axis } else { neg(axis) }, ex }, loops)
    };
    let n = segs.len();
    ring(s, segs[0].1, bore, segs[0].0, false)?;
    let mut walls = vec![];
    for (i, &(r, z0, z1)) in segs.iter().enumerate() {
        let (c0, c1) = (at(z0), at(z1));
        let (a0, b0, a1, b1) = (add(c0, mul(ex, r)), sub(c0, mul(ex, r)), add(c1, mul(ex, r)), sub(c1, mul(ex, r)));
        let sf = Surf::Cyl { o: c0, axis, ex, r, out: true };
        let f1 = s.add_face(sf.clone(), vec![vec![(a0, Seg::Arc { c: c0, axis }), (b0, Seg::Line), (b1, Seg::Arc { c: c1, axis: neg(axis) }), (a1, Seg::Line)]])?;
        let f2 = s.add_face(sf, vec![vec![(b0, Seg::Arc { c: c0, axis }), (a0, Seg::Line), (a1, Seg::Arc { c: c1, axis: neg(axis) }), (b1, Seg::Line)]])?;
        walls.push([f1, f2]);
        if i + 1 < n {
            let rn = segs[i + 1].0;
            if (rn - r).abs() < 1e-9 { return Err("이웃 구간의 반지름이 같음".into()); }
            ring(s, z1, r.min(rn), r.max(rn), rn < r)?;
        }
    }
    ring(s, segs[n - 1].2, bore, segs[n - 1].0, true)?;
    if bore > 0.0 { hole_wall(s, at(segs[0].1), at(segs[n - 1].2), bore, ex)?; }
    Ok(Stack { walls })
}

// ───────────── 부품 ─────────────

/// 블록 공통: 양쪽 M8 볼트 구멍 (Y 방향, ø8.6)
fn block_holes(s: &mut Solid, front_l: usize, front_r: usize, back: usize) -> Result<(), String> {
    drill(s, front_l, back, [-PITCH / 2.0, 0.0, BH / 2.0], [-PITCH / 2.0, BT, BH / 2.0], 4.3)?;
    drill(s, front_r, back, [PITCH / 2.0, 0.0, BH / 2.0], [PITCH / 2.0, BT, BH / 2.0], 4.3)
}

/// 축 블록: 반원 홈 ø20.3 (중심이 블록 면에서 1 mm 밖), 위쪽 0.8 모따기. nut = true 면 고정 볼트 구멍과 사각 너트 포켓.
pub fn shaft_block(nut: bool) -> Result<Solid, String> {
    let mut s = Solid::default();
    let (hw, r, cy, ch) = (BW / 2.0, R_BORE, -GAP / 2.0, 0.8);
    let (z1, rt) = (BH - ch, R_BORE + ch);
    let x0 = (r * r - cy * cy).sqrt(); // 홈이 앞면(y=0)과 만나는 곳
    let x1 = (rt * rt - cy * cy).sqrt(); // 모따기 끝이 앞면과 만나는 곳
    let c = |z: f64| [0.0, cy, z];
    // 모따기 원뿔과 앞면이 만나는 쌍곡선: (z − zc)² − x² = cy² (z 쪽으로 열림)
    let zc = z1 - r;
    let hyp = |sx: f64| Seg::Hyp { c: [0.0, 0.0, zc], xd: Z, yd: [sx, 0.0, 0.0], a: cy.abs(), b: cy.abs() };
    let l = Seg::Line;
    // 바닥, 윗면
    s.add_face(Surf::Plane { o: [0.0, 0.0, 0.0], n: neg(Z), ex: X }, vec![vec![([-hw, 0.0, 0.0], l.clone()), ([-x0, 0.0, 0.0], Seg::Arc { c: c(0.0), axis: neg(Z) }), ([x0, 0.0, 0.0], l.clone()), ([hw, 0.0, 0.0], l.clone()), ([hw, BT, 0.0], l.clone()), ([-hw, BT, 0.0], l.clone())]])?;
    s.add_face(Surf::Plane { o: [0.0, 0.0, BH], n: Z, ex: X }, vec![vec![([-hw, 0.0, BH], l.clone()), ([-x1, 0.0, BH], Seg::Arc { c: c(BH), axis: neg(Z) }), ([x1, 0.0, BH], l.clone()), ([hw, 0.0, BH], l.clone()), ([hw, BT, BH], l.clone()), ([-hw, BT, BH], l.clone())]])?;
    // 뒷면(판에 닿는 면), 옆면
    let back = s.add_face(Surf::Plane { o: [0.0, BT, 0.0], n: Y, ex: X }, vec![vec![([-hw, BT, 0.0], l.clone()), ([hw, BT, 0.0], l.clone()), ([hw, BT, BH], l.clone()), ([-hw, BT, BH], l.clone())]])?;
    s.add_face(Surf::Plane { o: [-hw, 0.0, 0.0], n: neg(X), ex: Y }, vec![vec![([-hw, 0.0, 0.0], l.clone()), ([-hw, BT, 0.0], l.clone()), ([-hw, BT, BH], l.clone()), ([-hw, 0.0, BH], l.clone())]])?;
    s.add_face(Surf::Plane { o: [hw, 0.0, 0.0], n: X, ex: Y }, vec![vec![([hw, 0.0, 0.0], l.clone()), ([hw, BT, 0.0], l.clone()), ([hw, BT, BH], l.clone()), ([hw, 0.0, BH], l.clone())]])?;
    // 앞면 (홈 양쪽)
    let fl = s.add_face(Surf::Plane { o: [0.0, 0.0, 0.0], n: neg(Y), ex: X }, vec![vec![([-hw, 0.0, 0.0], l.clone()), ([-x0, 0.0, 0.0], l.clone()), ([-x0, 0.0, z1], hyp(-1.0)), ([-x1, 0.0, BH], l.clone()), ([-hw, 0.0, BH], l.clone())]])?;
    let fr = s.add_face(Surf::Plane { o: [0.0, 0.0, 0.0], n: neg(Y), ex: X }, vec![vec![([x0, 0.0, 0.0], l.clone()), ([hw, 0.0, 0.0], l.clone()), ([hw, 0.0, BH], l.clone()), ([x1, 0.0, BH], hyp(1.0)), ([x0, 0.0, z1], l.clone())]])?;
    // 홈 (원통) 과 모따기 (원뿔)
    let bore = s.add_face(Surf::Cyl { o: c(0.0), axis: Z, ex: Y, r, out: false }, vec![vec![([-x0, 0.0, 0.0], Seg::Arc { c: c(0.0), axis: neg(Z) }), ([x0, 0.0, 0.0], l.clone()), ([x0, 0.0, z1], Seg::Arc { c: c(z1), axis: Z }), ([-x0, 0.0, z1], l.clone())]])?;
    s.add_face(Surf::Cone { o: c(z1), axis: Z, ex: Y, r, half: std::f64::consts::FRAC_PI_4, out: false }, vec![vec![([-x0, 0.0, z1], Seg::Arc { c: c(z1), axis: neg(Z) }), ([x0, 0.0, z1], hyp(1.0)), ([x1, 0.0, BH], Seg::Arc { c: c(BH), axis: Z }), ([-x1, 0.0, BH], hyp(-1.0))]])?;
    block_holes(&mut s, fl, fr, back)?;
    if nut {
        // 사각 너트 포켓 14.6 × 14.6 × 6.3 (뒷면에서), 고정 볼트 구멍 ø8.6 (홈 → 포켓 바닥)
        let (pw, py, zc2, hr) = (7.3, BT - 6.3, BH / 2.0, 4.3);
        let (za, zb) = (zc2 - pw, zc2 + pw);
        s.add_loop(back, &vec![([-pw, BT, za], l.clone()), ([pw, BT, za], l.clone()), ([pw, BT, zb], l.clone()), ([-pw, BT, zb], l.clone())])?;
        s.add_face(Surf::Plane { o: [-pw, py, za], n: X, ex: Y }, vec![vec![([-pw, py, za], l.clone()), ([-pw, BT, za], l.clone()), ([-pw, BT, zb], l.clone()), ([-pw, py, zb], l.clone())]])?;
        s.add_face(Surf::Plane { o: [pw, py, za], n: neg(X), ex: Y }, vec![vec![([pw, py, za], l.clone()), ([pw, BT, za], l.clone()), ([pw, BT, zb], l.clone()), ([pw, py, zb], l.clone())]])?;
        s.add_face(Surf::Plane { o: [-pw, py, za], n: Z, ex: X }, vec![vec![([-pw, py, za], l.clone()), ([pw, py, za], l.clone()), ([pw, BT, za], l.clone()), ([-pw, BT, za], l.clone())]])?;
        s.add_face(Surf::Plane { o: [-pw, py, zb], n: neg(Z), ex: X }, vec![vec![([-pw, py, zb], l.clone()), ([pw, py, zb], l.clone()), ([pw, BT, zb], l.clone()), ([-pw, BT, zb], l.clone())]])?;
        let pc = [0.0, py, zc2];
        let (top, bot) = ([0.0, py, zc2 + hr], [0.0, py, zc2 - hr]);
        s.add_face(Surf::Plane { o: [0.0, py, 0.0], n: Y, ex: X }, vec![
            vec![([-pw, py, za], l.clone()), ([pw, py, za], l.clone()), ([pw, py, zb], l.clone()), ([-pw, py, zb], l.clone())],
            vec![(top, Seg::Arc { c: pc, axis: Y }), (bot, Seg::Arc { c: pc, axis: Y })],
        ])?;
        // 구멍이 홈(원통)과 만나는 안장 꼴 곡선: 3차 스플라인 32조각씩으로 적는다 (부피 오차 0.0001 mm³ 아래)
        let sad = |t: f64| -> (V3, V3) {
            let (ct, st) = (t.cos(), t.sin());
            let q = (r * r - hr * hr * ct * ct).sqrt();
            ([hr * ct, cy + q, zc2 + hr * st], [-hr * st, hr * hr * ct * st / q, hr * ct])
        };
        let half = |t0: f64, t1: f64| -> Vec<[V3; 4]> {
            let m = 32;
            (0..m).map(|i| {
                let (a, b) = (t0 + (t1 - t0) * i as f64 / m as f64, t0 + (t1 - t0) * (i + 1) as f64 / m as f64);
                let ((p0, d0), (p3, d3)) = (sad(a), sad(b));
                let h = (b - a) / 3.0;
                [p0, add(p0, mul(d0, h)), sub(p3, mul(d3, h)), p3]
            }).collect()
        };
        let hp = std::f64::consts::FRAC_PI_2;
        let (sb, sa) = (sad(-hp).0, sad(hp).0); // 아래 점, 위 점
        let (bz_px, bz_nx) = (half(-hp, hp), half(hp, 3.0 * hp)); // +x 쪽 (아래 → 위), −x 쪽 (위 → 아래)
        s.add_loop(bore, &vec![(sb, Seg::Bez(bz_px.clone())), (sa, Seg::Bez(bz_nx.clone()))])?;
        let hole = Surf::Cyl { o: [0.0, 0.0, zc2], axis: Y, ex: Z, r: hr, out: false };
        s.add_face(hole.clone(), vec![vec![(sb, Seg::Bez(bz_px)), (sa, l.clone()), (top, Seg::Arc { c: pc, axis: Y }), (bot, l.clone())]])?;
        s.add_face(hole, vec![vec![(sa, Seg::Bez(bz_nx)), (sb, l.clone()), (bot, Seg::Arc { c: pc, axis: Y }), (top, l.clone())]])?;
    }
    Ok(s)
}

/// V블록 (기존 출력물): V홈 입구 약 42, 깊이 10, 바닥 9
pub fn v_block() -> Result<Solid, String> {
    let mut s = Solid::default();
    let hw = BW / 2.0;
    // 파이썬 판은 V 단면을 (±21, −0.01) 에서 시작해 잘랐다. 앞면(y=0)과 만나는 곳을 그대로 맞춘다.
    let xv = 21.0 - 16.5 * 0.01 / 10.01;
    let outer: Prof = vec![((-hw, 0.0), S2::Line), ((-xv, 0.0), S2::Line), ((-4.5, 10.0), S2::Line), ((4.5, 10.0), S2::Line), ((xv, 0.0), S2::Line), ((hw, 0.0), S2::Line), ((hw, BT), S2::Line), ((-hw, BT), S2::Line)];
    let p = prism(&mut s, [0.0, 0.0, 0.0], X, Y, BH, &outer, &[])?;
    block_holes(&mut s, p.sides[0], p.sides[4], p.sides[6])?;
    Ok(s)
}

/// 탄소판 30 × 300 × 6T. 구멍 ø8.5 넷, center_hole = true 면 가운데 ø9 하나 더.
pub fn plate(center_hole: bool) -> Result<Solid, String> {
    let mut s = Solid::default();
    let mut holes: Vec<Prof> = [E_END, E_END + PITCH, E_END + L, E_END + L + PITCH].iter().map(|&x| circ((x, 15.0), 4.25, false)).collect();
    if center_hole { holes.push(circ((E_END + PITCH / 2.0, 15.0), 4.5, false)); }
    // 단면은 XZ, 두께 방향은 X×Z = −Y 이므로 y = 6 에서 0 으로 밀어낸다
    prism(&mut s, [0.0, 6.0, 0.0], X, Z, 6.0, &rect(0.0, 0.0, 300.0, 30.0), &holes)?;
    Ok(s)
}

/// 렌치볼트: 머리 z −8..0 (ø13), 몸통 z 0..length (ø8)
pub fn bolt(length: f64) -> Result<Solid, String> {
    let mut s = Solid::default();
    stack(&mut s, [0.0; 3], Z, X, &[(6.5, -8.0, 0.0), (4.0, 0.0, length)], 0.0)?;
    Ok(s)
}
/// 육각 너트 M8 (맞변 13, 두께 6.5)
pub fn hex_nut() -> Result<Solid, String> {
    let mut s = Solid::default();
    let rr = 13.0 / 30f64.to_radians().cos() / 2.0;
    let outer: Prof = (0..6).map(|i| { let a = (60.0 * i as f64).to_radians(); ((rr * a.cos(), rr * a.sin()), S2::Line) }).collect();
    prism(&mut s, [0.0; 3], X, Y, 6.5, &outer, &[circ((0.0, 0.0), 4.0, false)])?;
    Ok(s)
}
/// 평와셔 M8 (ø16 × ø8.4 × 1.6)
pub fn washer() -> Result<Solid, String> {
    let mut s = Solid::default();
    prism(&mut s, [0.0; 3], X, Y, 1.6, &circ((0.0, 0.0), 8.0, true), &[circ((0.0, 0.0), 4.2, false)])?;
    Ok(s)
}
/// 사각 너트 M8 (14 × 14 × 6)
pub fn sq_nut() -> Result<Solid, String> {
    let mut s = Solid::default();
    prism(&mut s, [0.0; 3], X, Y, 6.0, &rect(-7.0, -7.0, 7.0, 7.0), &[circ((0.0, 0.0), 4.0, false)])?;
    Ok(s)
}
/// 로봇 축 (상대품): ø20 × 30, D컷 1 mm (끝에서 10~20), 스토퍼 ø40, 속구멍 ø14
pub fn ref_shaft() -> Result<Solid, String> {
    let mut s = Solid::default();
    let st = stack(&mut s, [0.0; 3], Z, X, &[(10.0, 0.0, 30.0), (20.0, 30.0, 45.0), (10.0, 45.0, 92.0)], 7.0)?;
    let (yd, za, zb) = (9.0, 10.0, 20.0);
    let xd = (100.0f64 - yd * yd).sqrt();
    let (ca, cb) = ([0.0, 0.0, za], [0.0, 0.0, zb]);
    let l = Seg::Line;
    // 아래 원통의 +Y 쪽 반에서 D컷 자리를 뺀다
    s.add_loop(st.walls[0][0], &vec![([xd, yd, za], Seg::Arc { c: ca, axis: Z }), ([-xd, yd, za], l.clone()), ([-xd, yd, zb], Seg::Arc { c: cb, axis: neg(Z) }), ([xd, yd, zb], l.clone())])?;
    s.add_face(Surf::Plane { o: [0.0, yd, 0.0], n: Y, ex: X }, vec![vec![([-xd, yd, za], l.clone()), ([xd, yd, za], l.clone()), ([xd, yd, zb], l.clone()), ([-xd, yd, zb], l.clone())]])?;
    s.add_face(Surf::Plane { o: ca, n: Z, ex: X }, vec![vec![([xd, yd, za], Seg::Arc { c: ca, axis: Z }), ([-xd, yd, za], l.clone())]])?;
    s.add_face(Surf::Plane { o: cb, n: neg(Z), ex: X }, vec![vec![([xd, yd, zb], Seg::Arc { c: cb, axis: Z }), ([-xd, yd, zb], l.clone())]])?;
    Ok(s)
}
/// 전동 드라이버 (상대품, 외형 추정). 부품 좌표에서 이미 x = L 에 있다.
pub fn ref_driver() -> Result<Solid, String> {
    let mut s = Solid::default();
    let segs = [(3.0, -108.0, -90.0), (7.0, -90.0, -75.0), (13.0, -75.0, -50.0), (15.0, -50.0, -8.0), (16.5, -8.0, -2.0), (11.0, -2.0, 32.0), (17.0, 32.0, 110.0), (19.0, 110.0, 170.0), (7.0, 170.0, 185.0)];
    stack(&mut s, [L, 0.0, 0.0], Z, X, &segs, 0.0)?;
    Ok(s)
}

// ───────────── 조립 ─────────────

pub const PRD: &str = "PRD-M0001_DRIVER-BRKT-T6B_A";
pub const S1: &str = "SUB-MFX01_SHAFT-CLAMP_A";
pub const S2N: &str = "SUB-MFX02_DRIVER-CLAMP_A";

pub struct Part {
    pub no: &'static str,
    pub kr: &'static str,
    pub mat: &'static str,
    pub prc: &'static str,
    pub kind: &'static str,
    pub col: &'static str,
    pub rho: f64, // kg/m³
    pub shape: Solid,
    pub locs: Vec<Mat>,
    pub parent: Option<&'static str>,
}

pub fn parts() -> Result<Vec<Part>, String> {
    let ybolt = -35.0 - 1.6;
    let bolt_x = [-29.0, 29.0, L - 29.0, L + 29.0];
    let t = Mat::t;
    Ok(vec![
        Part { no: "PRT-PHD01_SHAFT-BLOCK-NUT_A", kr: "축 블록 (너트 포켓)", mat: "PLA", prc: "3DP-FDM", kind: "MAKE", col: "#e07b39", rho: 1240.0, shape: shaft_block(true)?, locs: vec![t(0.0, 1.0, 0.0)], parent: Some(S1) },
        Part { no: "PRT-PHD02_SHAFT-BLOCK_A", kr: "축 블록", mat: "PLA", prc: "3DP-FDM", kind: "MAKE", col: "#f2b134", rho: 1240.0, shape: shaft_block(false)?, locs: vec![t(0.0, -1.0, 0.0).then(&Mat::FLIP)], parent: Some(S1) },
        Part { no: "PRT-BNT02_SQ-NUT-M8_A", kr: "사각 너트 M8", mat: "SUS304", prc: "-", kind: "BUY", col: "#c0392b", rho: 7930.0, shape: sq_nut()?, locs: vec![t(0.0, 22.85, 15.0).then(&Mat::TO_PY)], parent: Some(S1) },
        Part { no: "PRT-BBT02_ISO4762-M8X30_A", kr: "고정 볼트 M8×30", mat: "SUS304", prc: "-", kind: "BUY", col: "#7d4fa3", rho: 7930.0, shape: bolt(30.0)?, locs: vec![t(0.0, 39.0, 15.0).then(&Mat::TO_NY)], parent: Some(S1) },
        Part { no: "PRT-PHD03_V-BLOCK_A", kr: "V블록 (기존)", mat: "PLA", prc: "3DP-FDM", kind: "MAKE", col: "#2a9d8f", rho: 1240.0, shape: v_block()?, locs: vec![t(L, 1.0, 0.0), t(L, -1.0, 0.0).then(&Mat::FLIP)], parent: Some(S2N) },
        Part { no: "PRT-CLM01_ARM-PLT-5H_A", kr: "탄소판 (구멍 5)", mat: "CFRP-T700-EP", prc: "CFRP-LAYUP", kind: "MAKE", col: "#3a3f45", rho: 1550.0, shape: plate(true)?, locs: vec![t(-29.0 - E_END, 29.0, 0.0)], parent: None },
        Part { no: "PRT-CLM02_ARM-PLT-4H_A", kr: "탄소판 (구멍 4)", mat: "CFRP-T700-EP", prc: "CFRP-LAYUP", kind: "MAKE", col: "#5a6068", rho: 1550.0, shape: plate(false)?, locs: vec![t(-29.0 - E_END, -35.0, 0.0)], parent: None },
        Part { no: "PRT-BBT01_ISO4762-M8X85_A", kr: "렌치볼트 M8×85", mat: "SUS304", prc: "-", kind: "BUY", col: "#3b6fb6", rho: 7930.0, shape: bolt(85.0)?, locs: bolt_x.iter().map(|&x| t(x, ybolt, 15.0).then(&Mat::TO_PY)).collect(), parent: None },
        Part { no: "PRT-BNT01_HEX-NUT-M8_A", kr: "육각 너트 M8", mat: "SUS304", prc: "-", kind: "BUY", col: "#7fb2e5", rho: 7930.0, shape: hex_nut()?, locs: bolt_x.iter().map(|&x| t(x, 36.6, 15.0).then(&Mat::TO_PY)).collect(), parent: None },
        Part { no: "PRT-BWS01_WASHER-M8_A", kr: "평와셔 M8", mat: "SUS304", prc: "-", kind: "BUY", col: "#b9c6d8", rho: 7930.0, shape: washer()?, locs: bolt_x.iter().flat_map(|&x| [ybolt, 35.0].map(|y| t(x, y, 15.0).then(&Mat::TO_PY))).collect(), parent: None },
    ])
}
pub fn refs() -> Result<Vec<Part>, String> {
    Ok(vec![
        Part { no: "REF-RSH01_T6B-SHAFT_A", kr: "로봇 축 (상대품)", mat: "-", prc: "-", kind: "REF", col: "#d9dde2", rho: 7850.0, shape: ref_shaft()?, locs: vec![Mat::ID], parent: None },
        Part { no: "REF-RMT01_E-DRIVER_A", kr: "전동 드라이버 (상대품)", mat: "-", prc: "-", kind: "REF", col: "#a9c4de", rho: 0.0, shape: ref_driver()?, locs: vec![Mat::ID], parent: None },
    ])
}
pub fn rgb(h: &str) -> [f64; 3] {
    [1, 3, 5].map(|i| u8::from_str_radix(&h[i..i + 2], 16).unwrap_or(0) as f64 / 255.0)
}
