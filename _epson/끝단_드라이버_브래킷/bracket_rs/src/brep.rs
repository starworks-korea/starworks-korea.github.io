//! 작은 경계 표현(B-rep): 평면·원통·원뿔 면과 직선·원호·쌍곡선·3차 스플라인 모서리.
//! 형상은 면을 직접 적어서 만든다(불리언 없음). 면을 넣을 때 고리 방향은 자동으로 맞추고,
//! 다 만든 뒤 check() 로 "모든 모서리가 두 면에서 서로 반대 방향으로 한 번씩 쓰였는지"(닫힌 솔리드)를 확인한다.
use crate::raster::{cross, dot, norm, sub, unit, V3};
use std::collections::HashMap;
use std::f64::consts::PI;

pub fn add(a: V3, b: V3) -> V3 { [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
pub fn mul(a: V3, s: f64) -> V3 { [a[0] * s, a[1] * s, a[2] * s] }
pub fn neg(a: V3) -> V3 { [-a[0], -a[1], -a[2]] }
fn dist(a: V3, b: V3) -> f64 { norm(sub(a, b)) }
/// v 를 축(단위 벡터) 둘레로 ang 만큼 돌린다 (오른손 법칙).
pub fn rot(v: V3, axis: V3, ang: f64) -> V3 {
    let (c, s) = (ang.cos(), ang.sin());
    add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1.0 - c)))
}
/// n 에 수직인 단위 벡터 하나
pub fn perp(n: V3) -> V3 {
    let a = if n[0].abs() < 0.9 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] };
    unit(cross(n, a))
}

/// 모서리 곡선. 모서리는 v0 → v1 방향.
#[derive(Clone, Debug)]
pub enum Curve {
    Line,
    /// 중심 c, 축 둘레로 반시계(오른손)로 v0 → v1
    Arc { c: V3, axis: V3 },
    /// p(u) = c + a·cosh(u)·xd + b·sinh(u)·yd, u 가 커지는 쪽으로 v0 → v1
    Hyperbola { c: V3, xd: V3, yd: V3, a: f64, b: f64 },
    /// 3차 베지어 조각을 이은 것 (v0 → v1)
    Bezier { segs: Vec<[V3; 4]> },
}

pub struct Edge { pub v0: usize, pub v1: usize, pub curve: Curve }

#[derive(Clone, Debug)]
pub enum Surf {
    /// n = 바깥쪽 법선, ex = 면 안의 기준 방향
    Plane { o: V3, n: V3, ex: V3 },
    /// out = true 면 법선이 축에서 멀어지는 쪽(볼록), false 면 축 쪽(구멍)
    Cyl { o: V3, axis: V3, ex: V3, r: f64, out: bool },
    /// o 에서 반지름 r, 축 방향으로 갈수록 tan(half) 만큼 커진다
    Cone { o: V3, axis: V3, ex: V3, r: f64, half: f64, out: bool },
}

pub struct Face { pub surf: Surf, pub loops: Vec<Vec<(usize, bool)>> }

/// 고리를 적는 꼴: (점, 그 점에서 다음 점까지의 선)
#[derive(Clone, Debug)]
pub enum Seg {
    Line,
    Arc { c: V3, axis: V3 },
    Hyp { c: V3, xd: V3, yd: V3, a: f64, b: f64 },
    Bez(Vec<[V3; 4]>),
}
pub type LoopSpec = Vec<(V3, Seg)>;

#[derive(Default)]
pub struct Solid { pub verts: Vec<V3>, pub edges: Vec<Edge>, pub faces: Vec<Face> }

/// 망을 만들 때의 정밀도: chord = 곡면에서 떨어지는 최대 거리(mm), ang = 조각 하나가 도는 최대 각(rad)
#[derive(Clone, Copy)]
pub struct Tol { pub chord: f64, pub ang: f64 }

pub struct Mesh { pub pos: Vec<V3>, pub tris: Vec<[u32; 3]> }

const EPS: f64 = 1e-7;

fn arc_angle(p: V3, q: V3, c: V3, axis: V3) -> f64 {
    let (a, b) = (sub(p, c), sub(q, c));
    let mut ang = dot(cross(a, b), axis).atan2(dot(a, b));
    if ang <= 1e-12 { ang += 2.0 * PI; }
    ang
}
fn hyp_u(p: V3, c: V3, yd: V3, b: f64) -> f64 { (dot(sub(p, c), yd) / b).asinh() }
fn bez(s: &[V3; 4], t: f64) -> V3 {
    let m = 1.0 - t;
    let (b0, b1, b2, b3) = (m * m * m, 3.0 * m * m * t, 3.0 * m * t * t, t * t * t);
    [0, 1, 2].map(|i| b0 * s[0][i] + b1 * s[1][i] + b2 * s[2][i] + b3 * s[3][i])
}

impl Solid {
    pub fn vert(&mut self, p: V3) -> usize {
        if let Some(i) = self.verts.iter().position(|q| dist(*q, p) < EPS) { return i; }
        self.verts.push(p);
        self.verts.len() - 1
    }
    /// 모서리 가운데 점 (같은 모서리인지 가리는 데 씀)
    fn mid(&self, e: &Edge) -> V3 {
        let (p, q) = (self.verts[e.v0], self.verts[e.v1]);
        match &e.curve {
            Curve::Line => mul(add(p, q), 0.5),
            Curve::Arc { c, axis } => add(*c, rot(sub(p, *c), *axis, arc_angle(p, q, *c, *axis) / 2.0)),
            Curve::Hyperbola { c, xd, yd, a, b } => {
                let u = (hyp_u(p, *c, *yd, *b) + hyp_u(q, *c, *yd, *b)) / 2.0;
                add(*c, add(mul(*xd, a * u.cosh()), mul(*yd, b * u.sinh())))
            }
            Curve::Bezier { segs } => {
                let n = segs.len();
                if n % 2 == 0 { segs[n / 2][0] } else { bez(&segs[n / 2], 0.5) }
            }
        }
    }
    /// p → q 를 잇는 모서리를 찾거나 만든다. (모서리 번호, 저장된 방향과 같은지)
    fn edge(&mut self, p: V3, q: V3, seg: &Seg) -> Result<(usize, bool), String> {
        let (a, b) = (self.vert(p), self.vert(q));
        if a == b { return Err(format!("양 끝이 같은 모서리 {:?}", p)); }
        let mut cand = Edge { v0: a, v1: b, curve: match seg {
            Seg::Line => Curve::Line,
            Seg::Arc { c, axis } => {
                if (dist(p, *c) - dist(q, *c)).abs() > 1e-6 { return Err(format!("원호 반지름이 맞지 않음 {:?} {:?} 중심 {:?}", p, q, c)); }
                Curve::Arc { c: *c, axis: unit(*axis) }
            }
            Seg::Hyp { c, xd, yd, a, b } => {
                // 양 끝이 정말 이 쌍곡선 위에 있는지 본다
                for e in [p, q] {
                    let (x, y) = (dot(sub(e, *c), *xd) / a, dot(sub(e, *c), *yd) / b);
                    if (x * x - y * y - 1.0).abs() > 1e-9 * (1.0 + x * x) { return Err(format!("쌍곡선 위에 있지 않은 끝점 {:?}", e)); }
                }
                Curve::Hyperbola { c: *c, xd: *xd, yd: *yd, a: *a, b: *b }
            }
            Seg::Bez(s) => Curve::Bezier { segs: s.clone() },
        } };
        // 쌍곡선은 u 가 커지는 쪽으로 저장한다
        if let Curve::Hyperbola { c, yd, b: bb, .. } = &cand.curve {
            if hyp_u(p, *c, *yd, *bb) > hyp_u(q, *c, *yd, *bb) { std::mem::swap(&mut cand.v0, &mut cand.v1); }
        }
        let m = self.mid(&cand);
        for (i, e) in self.edges.iter().enumerate() {
            if ((e.v0 == a && e.v1 == b) || (e.v0 == b && e.v1 == a)) && dist(self.mid(e), m) < 1e-6 {
                return Ok((i, e.v0 == a));
            }
        }
        let fwd = cand.v0 == a;
        self.edges.push(cand);
        Ok((self.edges.len() - 1, fwd))
    }
    /// 모서리를 따라가는 점들 (v0 → v1, 양 끝 포함)
    pub fn edge_points(&self, e: &Edge, t: Tol) -> Vec<V3> {
        let (p, q) = (self.verts[e.v0], self.verts[e.v1]);
        match &e.curve {
            Curve::Line => vec![p, q],
            Curve::Arc { c, axis } => {
                let r = dist(p, *c);
                let ang = arc_angle(p, q, *c, *axis);
                let n = (ang / step_angle(r, t)).ceil().max(1.0) as usize;
                let mut v: Vec<V3> = (0..n).map(|i| add(*c, rot(sub(p, *c), *axis, ang * i as f64 / n as f64))).collect();
                v[0] = p;
                v.push(q);
                v
            }
            Curve::Hyperbola { c, xd, yd, a, b } => {
                let (u0, u1) = (hyp_u(p, *c, *yd, *b), hyp_u(q, *c, *yd, *b));
                let n = 8;
                let mut v: Vec<V3> = (0..n).map(|i| { let u = u0 + (u1 - u0) * i as f64 / n as f64; add(*c, add(mul(*xd, a * u.cosh()), mul(*yd, b * u.sinh()))) }).collect();
                v[0] = p;
                v.push(q);
                v
            }
            Curve::Bezier { segs } => {
                // 조각마다 현에서 벗어나는 정도와 꺾이는 각이 정밀도 안에 들 때까지 반씩 나눈다
                fn split(s: &[V3; 4], t0: f64, t1: f64, t: Tol, depth: u32, out: &mut Vec<V3>) {
                    let (a, b, m) = (bez(s, t0), bez(s, t1), bez(s, (t0 + t1) / 2.0));
                    let dev = dist(m, mul(add(a, b), 0.5));
                    let (d0, d1) = (sub(m, a), sub(b, m));
                    let turn = (dot(d0, d1) / (norm(d0) * norm(d1)).max(1e-300)).clamp(-1.0, 1.0).acos();
                    if depth < 12 && (dev > t.chord / 2.0 || turn > t.ang / 2.0) {
                        split(s, t0, (t0 + t1) / 2.0, t, depth + 1, out);
                        out.push(m);
                        split(s, (t0 + t1) / 2.0, t1, t, depth + 1, out);
                    }
                }
                let mut v = vec![p];
                for (si, s) in segs.iter().enumerate() {
                    split(s, 0.0, 1.0, t, 0, &mut v);
                    v.push(if si == segs.len() - 1 { q } else { s[3] });
                }
                v
            }
        }
    }
    fn make_loop(&mut self, spec: &LoopSpec) -> Result<Vec<(usize, bool)>, String> {
        let n = spec.len();
        let mut out = Vec::with_capacity(n);
        for i in 0..n {
            out.push(self.edge(spec[i].0, spec[(i + 1) % n].0, &spec[i].1)?);
        }
        Ok(out)
    }
    /// 면을 넣는다. 첫 고리가 바깥 고리, 나머지는 구멍. 방향은 알아서 맞춘다.
    pub fn add_face(&mut self, surf: Surf, loops: Vec<LoopSpec>) -> Result<usize, String> {
        self.faces.push(Face { surf, loops: vec![] });
        let f = self.faces.len() - 1;
        for l in &loops { self.add_loop(f, l)?; }
        Ok(f)
    }
    /// 이미 있는 면에 고리를 더한다 (첫 고리가 아니면 구멍).
    pub fn add_loop(&mut self, f: usize, spec: &LoopSpec) -> Result<(), String> {
        let mut lp = self.make_loop(spec)?;
        let outer = self.faces[f].loops.is_empty();
        let coarse = Tol { chord: 0.05, ang: 0.3 };
        let pts = self.loop_points(&lp, coarse).0;
        let uv = unwrap_loop(&self.faces[f].surf, &pts, None)?;
        let mut area = 0.0;
        for i in 0..uv.len() {
            let (a, b) = (uv[i], uv[(i + 1) % uv.len()]);
            area += a.0 * b.1 - b.0 * a.1;
        }
        let out = match &self.faces[f].surf { Surf::Plane { .. } => true, Surf::Cyl { out, .. } | Surf::Cone { out, .. } => *out };
        let ccw = (area > 0.0) == out;
        if area.abs() < 1e-9 { return Err("넓이가 없는 고리".into()); }
        if ccw != outer {
            lp.reverse();
            for e in lp.iter_mut() { e.1 = !e.1; }
        }
        self.faces[f].loops.push(lp);
        Ok(())
    }
    /// 고리를 따라가는 점들(닫는 점은 빼고)과, 각 점이 어느 모서리의 몇 번째 점인지
    fn loop_points(&self, lp: &[(usize, bool)], t: Tol) -> (Vec<V3>, Vec<(usize, usize)>) {
        let (mut pts, mut ids) = (vec![], vec![]);
        for &(ei, fwd) in lp {
            let ep = self.edge_points(&self.edges[ei], t);
            let n = ep.len();
            for k in 0..n - 1 {
                let j = if fwd { k } else { n - 1 - k };
                pts.push(ep[j]);
                ids.push((ei, j));
            }
        }
        (pts, ids)
    }
    /// 닫힌 솔리드인지 확인: 모든 모서리가 정방향 한 번, 역방향 한 번. (면, 모서리, 꼭짓점, 고리 수)를 돌려준다.
    pub fn check(&self) -> Result<(usize, usize, usize, usize), String> {
        let mut use_f = vec![0; self.edges.len()];
        let mut use_r = vec![0; self.edges.len()];
        let mut nl = 0;
        for f in &self.faces {
            if f.loops.is_empty() { return Err("고리가 없는 면".into()); }
            for l in &f.loops {
                nl += 1;
                for &(e, fwd) in l { if fwd { use_f[e] += 1 } else { use_r[e] += 1 } }
            }
        }
        for i in 0..self.edges.len() {
            if use_f[i] != 1 || use_r[i] != 1 {
                let e = &self.edges[i];
                return Err(format!("모서리 {} ({:?} → {:?}) 가 정방향 {}번, 역방향 {}번 쓰임", i, self.verts[e.v0], self.verts[e.v1], use_f[i], use_r[i]));
            }
        }
        Ok((self.faces.len(), self.edges.len(), self.verts.len(), nl))
    }

    /// 삼각형 망. 모서리 점은 모서리마다 한 번만 만들어 이웃 면이 같은 점을 쓴다(틈 없음).
    pub fn mesh(&self, t: Tol) -> Result<Mesh, String> {
        let mut pos: Vec<V3> = self.verts.clone();
        // 모서리 점 → 전체 점 번호
        let mut eidx: Vec<Vec<u32>> = Vec::with_capacity(self.edges.len());
        for e in &self.edges {
            let ep = self.edge_points(e, t);
            let mut ix = vec![e.v0 as u32];
            for p in &ep[1..ep.len() - 1] { pos.push(*p); ix.push(pos.len() as u32 - 1); }
            ix.push(e.v1 as u32);
            eidx.push(ix);
        }
        let mut tris: Vec<[u32; 3]> = vec![];
        for f in &self.faces {
            let mut uv: Vec<(f64, f64)> = vec![];
            let mut gid: Vec<u32> = vec![];
            let mut holes: Vec<usize> = vec![];
            let mut center: Option<f64> = None;
            for (li, lp) in f.loops.iter().enumerate() {
                let (pts, ids) = self.loop_points(lp, t);
                let luv = unwrap_loop(&f.surf, &pts, center)?;
                if li == 0 {
                    let (mn, mx) = luv.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |a, p| (a.0.min(p.0), a.1.max(p.0)));
                    center = Some((mn + mx) / 2.0);
                } else {
                    holes.push(uv.len());
                }
                for (k, p) in luv.iter().enumerate() {
                    uv.push(*p);
                    gid.push(eidx[ids[k].0][ids[k].1]);
                }
            }
            // 곡면은 축 방향을 눌러서 분할한다: 각 방향으로 가까운 점끼리 이어져 삼각형이 곡면을 잘 따른다
            let mut ft: Vec<[usize; 3]> = match surf_radius(&f.surf) {
                None => triangulate(&uv, &holes)?,
                Some((rr, _)) => {
                    let lim = step_angle(rr, t) * rr;
                    let (lo, hi) = uv.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |a, p| (a.0.min(p.1), a.1.max(p.1)));
                    let k = lim / (hi - lo).max(lim);
                    let sq: Vec<(f64, f64)> = uv.iter().map(|p| (p.0, p.1 * k)).collect();
                    triangulate(&sq, &holes)?
                }
            };
            // 곡면은 안쪽 변이 너무 많이 돌지 않게 더 나눈다 (경계 변은 그대로 둔다)
            if let Some((rr, _)) = surf_radius(&f.surf) {
                let mut lim = step_angle(rr, t) * rr * 1.0001;
                let nb = uv.len();
                let mut boundary: HashMap<(usize, usize), ()> = HashMap::new();
                let mut start = 0;
                let mut ends: Vec<usize> = holes.clone();
                ends.push(nb);
                for &end in &ends {
                    for i in start..end {
                        let j = if i + 1 == end { start } else { i + 1 };
                        boundary.insert((i.min(j), i.max(j)), ());
                        // 경계 변은 나누지 않으므로, 한계가 경계 변보다 작으면 끝없이 나누게 된다
                        lim = lim.max((uv[i].0 - uv[j].0).abs() * 1.0001);
                    }
                    start = end;
                }
                let mut midc: HashMap<(usize, usize), usize> = HashMap::new();
                loop {
                    let mut next: Vec<[usize; 3]> = Vec::with_capacity(ft.len());
                    let mut changed = false;
                    for tr in &ft {
                        let mut m = [usize::MAX; 3];
                        for k in 0..3 {
                            let (a, b) = (tr[k], tr[(k + 1) % 3]);
                            let key = (a.min(b), a.max(b));
                            if boundary.contains_key(&key) { continue; }
                            if (uv[a].0 - uv[b].0).abs() > lim {
                                m[k] = *midc.entry(key).or_insert_with(|| {
                                    let p = ((uv[a].0 + uv[b].0) / 2.0, (uv[a].1 + uv[b].1) / 2.0);
                                    uv.push(p);
                                    pos.push(surf_point(&f.surf, p));
                                    gid.push(pos.len() as u32 - 1);
                                    uv.len() - 1
                                });
                            }
                        }
                        let [a, b, c] = *tr;
                        match (m[0] != usize::MAX, m[1] != usize::MAX, m[2] != usize::MAX) {
                            (false, false, false) => next.push(*tr),
                            (true, false, false) => { next.push([a, m[0], c]); next.push([m[0], b, c]); changed = true; }
                            (false, true, false) => { next.push([a, b, m[1]]); next.push([a, m[1], c]); changed = true; }
                            (false, false, true) => { next.push([a, b, m[2]]); next.push([m[2], b, c]); changed = true; }
                            (true, true, false) => { next.push([m[0], b, m[1]]); next.push([a, m[0], m[1]]); next.push([a, m[1], c]); changed = true; }
                            (false, true, true) => { next.push([m[2], m[1], c]); next.push([a, b, m[1]]); next.push([a, m[1], m[2]]); changed = true; }
                            (true, false, true) => { next.push([a, m[0], m[2]]); next.push([m[0], b, c]); next.push([m[0], c, m[2]]); changed = true; }
                            (true, true, true) => { next.push([a, m[0], m[2]]); next.push([m[0], b, m[1]]); next.push([m[2], m[1], c]); next.push([m[0], m[1], m[2]]); changed = true; }
                        }
                    }
                    ft = next;
                    if !changed { break; }
                }
            }
            for tr in ft {
                let (a, b, c) = (gid[tr[0]], gid[tr[1]], gid[tr[2]]);
                let (pa, pb, pc) = (pos[a as usize], pos[b as usize], pos[c as usize]);
                let nrm = cross(sub(pb, pa), sub(pc, pa));
                if norm(nrm) < 1e-14 { continue; }
                let cen = mul(add(add(pa, pb), pc), 1.0 / 3.0);
                if dot(nrm, surf_normal(&f.surf, cen)) >= 0.0 { tris.push([a, b, c]); } else { tris.push([a, c, b]); }
            }
        }
        Ok(Mesh { pos, tris })
    }
}

/// 고리들(첫 고리가 바깥, holes 는 구멍 고리가 시작하는 자리)로 둘러싸인 2D 영역을 삼각형으로 나눈다.
/// 제약 들로네 분할(spade)을 쓰고, 영역 밖 삼각형은 무게중심의 안팎 판정(짝홀)으로 버린다.
fn triangulate(uv: &[(f64, f64)], holes: &[usize]) -> Result<Vec<[usize; 3]>, String> {
    use spade::{ConstrainedDelaunayTriangulation, Point2, Triangulation};
    let mut cdt = ConstrainedDelaunayTriangulation::<Point2<f64>>::new();
    let mut hs = Vec::with_capacity(uv.len());
    let mut back: Vec<usize> = vec![]; // spade 꼭짓점 번호 → 우리 점 번호
    for (i, p) in uv.iter().enumerate() {
        let h = cdt.insert(Point2::new(p.0, p.1)).map_err(|e| format!("삼각 분할 점: {e:?}"))?;
        if h.index() != back.len() { return Err(format!("면의 경계에 같은 점이 두 번 나옴 ({:.6}, {:.6})", p.0, p.1)); }
        back.push(i);
        hs.push(h);
    }
    let mut ends: Vec<usize> = holes.to_vec();
    ends.push(uv.len());
    let mut segs: Vec<(usize, usize)> = vec![];
    let mut start = 0;
    for &end in &ends {
        for i in start..end {
            let j = if i + 1 == end { start } else { i + 1 };
            if !cdt.can_add_constraint(hs[i], hs[j]) { return Err("면의 경계선이 서로 엇갈림".into()); }
            cdt.add_constraint(hs[i], hs[j]);
            segs.push((i, j));
        }
        start = end;
    }
    let inside = |x: f64, y: f64| -> bool {
        let mut c = false;
        for &(i, j) in &segs {
            let (a, b) = (uv[i], uv[j]);
            if (a.1 > y) != (b.1 > y) && x < a.0 + (y - a.1) * (b.0 - a.0) / (b.1 - a.1) { c = !c; }
        }
        c
    };
    let mut out = vec![];
    for f in cdt.inner_faces() {
        let v = f.vertices();
        let ix = [back[v[0].fix().index()], back[v[1].fix().index()], back[v[2].fix().index()]];
        let (cx, cy) = ((uv[ix[0]].0 + uv[ix[1]].0 + uv[ix[2]].0) / 3.0, (uv[ix[0]].1 + uv[ix[1]].1 + uv[ix[2]].1) / 3.0);
        if inside(cx, cy) { out.push(ix); }
    }
    Ok(out)
}

/// 반지름 r 인 원을 정밀도 t 로 나눌 때 한 조각의 각
pub fn step_angle(r: f64, t: Tol) -> f64 {
    let a = if t.chord < r { 2.0 * (1.0 - t.chord / r).acos() } else { PI / 2.0 };
    a.min(t.ang).max(1e-4)
}
fn surf_radius(s: &Surf) -> Option<(f64, f64)> {
    match s { Surf::Plane { .. } => None, Surf::Cyl { r, .. } => Some((*r, 0.0)), Surf::Cone { r, half, .. } => Some((*r, *half)) }
}
/// 면의 매개변수 좌표 (평면: 면 안 좌표, 곡면: 각 × 반지름, 축 방향 거리)
fn surf_uv(s: &Surf, p: V3) -> (f64, f64) {
    match s {
        Surf::Plane { o, n, ex } => { let d = sub(p, *o); (dot(d, *ex), dot(d, cross(*n, *ex))) }
        Surf::Cyl { o, axis, ex, r, .. } | Surf::Cone { o, axis, ex, r, .. } => {
            let d = sub(p, *o);
            (dot(d, cross(*axis, *ex)).atan2(dot(d, *ex)) * r, dot(d, *axis))
        }
    }
}
fn surf_point(s: &Surf, uv: (f64, f64)) -> V3 {
    match s {
        Surf::Plane { o, n, ex } => add(*o, add(mul(*ex, uv.0), mul(cross(*n, *ex), uv.1))),
        Surf::Cyl { o, axis, ex, r, .. } => {
            let th = uv.0 / r;
            add(add(*o, mul(*axis, uv.1)), add(mul(*ex, r * th.cos()), mul(cross(*axis, *ex), r * th.sin())))
        }
        Surf::Cone { o, axis, ex, r, half, .. } => {
            let th = uv.0 / r;
            let rr = r + uv.1 * half.tan();
            add(add(*o, mul(*axis, uv.1)), add(mul(*ex, rr * th.cos()), mul(cross(*axis, *ex), rr * th.sin())))
        }
    }
}
/// 바깥쪽 법선 (곡면은 방향만 맞으면 된다)
fn surf_normal(s: &Surf, p: V3) -> V3 {
    match s {
        Surf::Plane { n, .. } => *n,
        Surf::Cyl { o, axis, out, .. } | Surf::Cone { o, axis, out, .. } => {
            let d = sub(p, *o);
            let rad = sub(d, mul(*axis, dot(d, *axis)));
            if *out { rad } else { neg(rad) }
        }
    }
}
/// 고리의 매개변수 좌표. 곡면에서는 각이 끊기지 않게 이어 붙인다. center 는 구멍 고리를 바깥 고리와 같은 바퀴에 놓기 위한 기준.
fn unwrap_loop(s: &Surf, pts: &[V3], center: Option<f64>) -> Result<Vec<(f64, f64)>, String> {
    let mut uv: Vec<(f64, f64)> = pts.iter().map(|p| surf_uv(s, *p)).collect();
    if let Some((r, _)) = surf_radius(s) {
        let period = 2.0 * PI * r;
        if let Some(c) = center {
            while uv[0].0 - c > period / 2.0 { uv[0].0 -= period; }
            while uv[0].0 - c < -period / 2.0 { uv[0].0 += period; }
        }
        for i in 1..uv.len() {
            while uv[i].0 - uv[i - 1].0 > period / 2.0 { uv[i].0 -= period; }
            while uv[i].0 - uv[i - 1].0 < -period / 2.0 { uv[i].0 += period; }
        }
        if (uv[uv.len() - 1].0 - uv[0].0).abs() > period / 2.0 { return Err("축을 한 바퀴 도는 고리는 쓸 수 없음 (면을 둘로 나눌 것)".into()); }
    }
    Ok(uv)
}

impl Mesh {
    /// 부피 (바깥 법선 기준, mm³)
    pub fn volume(&self) -> f64 {
        self.tris.iter().map(|t| { let (a, b, c) = (self.pos[t[0] as usize], self.pos[t[1] as usize], self.pos[t[2] as usize]); dot(a, cross(b, c)) / 6.0 }).sum()
    }
    pub fn bbox(&self) -> (V3, V3) {
        let mut lo = [f64::INFINITY; 3];
        let mut hi = [f64::NEG_INFINITY; 3];
        for t in &self.tris { for &i in t { let p = self.pos[i as usize]; for k in 0..3 { lo[k] = lo[k].min(p[k]); hi[k] = hi[k].max(p[k]); } } }
        (lo, hi)
    }
    /// 닫힌 망인지: 모든 변이 서로 반대 방향으로 한 번씩
    pub fn closed(&self) -> bool {
        let mut m: HashMap<(u32, u32), i32> = HashMap::new();
        for t in &self.tris { for k in 0..3 { *m.entry((t[k], t[(k + 1) % 3])).or_insert(0) += 1; } }
        m.iter().all(|(&(a, b), &n)| n == 1 && m.get(&(b, a)) == Some(&1))
    }
    pub fn transformed(&self, m: &crate::model::Mat) -> Mesh {
        Mesh { pos: self.pos.iter().map(|p| m.apply(*p)).collect(), tris: self.tris.clone() }
    }
    /// 이진 STL 로 저장
    pub fn save_stl(&self, path: &str, name: &str) -> Result<usize, String> {
        let mut b: Vec<u8> = Vec::with_capacity(84 + 50 * self.tris.len());
        let mut head = [0u8; 80];
        let nb = name.as_bytes();
        head[..nb.len().min(80)].copy_from_slice(&nb[..nb.len().min(80)]);
        b.extend_from_slice(&head);
        b.extend_from_slice(&(self.tris.len() as u32).to_le_bytes());
        for t in &self.tris {
            let (p0, p1, p2) = (self.pos[t[0] as usize], self.pos[t[1] as usize], self.pos[t[2] as usize]);
            let n = cross(sub(p1, p0), sub(p2, p0));
            let l = norm(n);
            let n = if l > 0.0 { mul(n, 1.0 / l) } else { [0.0; 3] };
            for v in [n, p0, p1, p2] { for c in v { b.extend_from_slice(&(c as f32).to_le_bytes()); } }
            b.extend_from_slice(&[0, 0]);
        }
        std::fs::write(path, b).map_err(|e| format!("{path}: {e}"))?;
        Ok(self.tris.len())
    }
}
