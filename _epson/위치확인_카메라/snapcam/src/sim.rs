//! 모의 카메라: T6-B602S 를 설명서 치수(T-B 설명서 43·50쪽)로 단순하게 그려 실제 카메라 화각으로 본 그림.
//! 설치 자리에서 어디까지 보이는지 미리 보고, 카메라 없이 다른 프로그램을 시험하는 데 쓴다.
//! 좌표는 제어기 좌표: X 오른쪽, Y 앞(J1 90도), Z 위, 원점은 J1 중심의 받침면.
use image::{Rgb, RgbImage};
use serde::Deserialize;

type V = [f64; 3];

#[derive(Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Pose {
    pub j1: f64,
    pub j2: f64,
    /// 축 끝이 가장 높은 자리에서 내려온 길이 0~200
    pub down: f64,
    pub u: f64,
}
impl Default for Pose {
    fn default() -> Self {
        Self { j1: 60.0, j2: 60.0, down: 100.0, u: 120.0 }
    }
}
impl Pose {
    pub fn xy(&self) -> (f64, f64) {
        let (a, b) = (self.j1.to_radians(), (self.j1 + self.j2).to_radians());
        (325.0 * a.cos() + 275.0 * b.cos(), 325.0 * a.sin() + 275.0 * b.sin())
    }
}

/// 카메라 자리와 화각
#[derive(Clone)]
pub struct View {
    pub pos: V,
    pub right: V,
    pub up: V,
    pub hfov: f64,
}
fn cross(a: V, b: V) -> V {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn dot(a: V, b: V) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn sub(a: V, b: V) -> V {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
impl View {
    pub fn top(x: f64, y: f64, height: f64, hfov: f64) -> Self {
        Self { pos: [x, y, height], right: [1.0, 0.0, 0.0], up: [0.0, 1.0, 0.0], hfov }
    }
    pub fn side(dist: f64, hfov: f64) -> Self {
        Self { pos: [dist, 450.0, 150.0], right: [0.0, 1.0, 0.0], up: [0.0, 0.0, 1.0], hfov }
    }
    /// (가로, 세로, 깊이)
    pub fn project(&self, p: V, w: f64, h: f64) -> (f64, f64, f64) {
        let d = sub(p, self.pos);
        let depth = dot(d, cross(self.up, self.right));
        let f = w / 2.0 / (self.hfov.to_radians() / 2.0).tan();
        (w / 2.0 + f * dot(d, self.right) / depth, h / 2.0 - f * dot(d, self.up) / depth, depth)
    }
}

struct Canvas<'a> {
    img: RgbImage,
    z: Vec<f32>,
    v: &'a View,
}
impl Canvas<'_> {
    fn tri(&mut self, t: [V; 3], c: [u8; 3]) {
        let n = cross(sub(t[1], t[0]), sub(t[2], t[0]));
        let l = dot(n, n).sqrt().max(1e-9);
        let lit = 0.55 + 0.45 * (dot(n, [0.35, -0.3, 0.88]) / l).abs();
        let c = Rgb(c.map(|k| (k as f64 * lit).min(255.0) as u8));
        let (w, h) = (self.img.width() as i64, self.img.height() as i64);
        let p = t.map(|q| self.v.project(q, w as f64, h as f64));
        if p.iter().any(|q| q.2 < 20.0) {
            return;
        }
        let area = (p[1].0 - p[0].0) * (p[2].1 - p[0].1) - (p[2].0 - p[0].0) * (p[1].1 - p[0].1);
        if area.abs() < 1e-9 {
            return;
        }
        let lo = |f: fn(&(f64, f64, f64)) -> f64| p.iter().map(f).fold(f64::MAX, f64::min).floor().max(0.0) as i64;
        let hi = |f: fn(&(f64, f64, f64)) -> f64, m: i64| p.iter().map(f).fold(f64::MIN, f64::max).ceil().min(m as f64 - 1.0) as i64;
        for y in lo(|q| q.1)..=hi(|q| q.1, h) {
            for x in lo(|q| q.0)..=hi(|q| q.0, w) {
                let (px, py) = (x as f64 + 0.5, y as f64 + 0.5);
                let e = |a: usize, b: usize| ((p[b].0 - p[a].0) * (py - p[a].1) - (px - p[a].0) * (p[b].1 - p[a].1)) / area;
                let (k0, k1, k2) = (e(1, 2), e(2, 0), e(0, 1));
                if k0 < 0.0 || k1 < 0.0 || k2 < 0.0 {
                    continue;
                }
                let iz = (k0 / p[0].2 + k1 / p[1].2 + k2 / p[2].2) as f32;
                let i = (y * w + x) as usize;
                if iz > self.z[i] {
                    self.z[i] = iz;
                    self.img.put_pixel(x as u32, y as u32, c);
                }
            }
        }
    }
    /// 바닥 모양(볼록)을 높이로 세운 기둥
    fn prism(&mut self, o: &[(f64, f64)], z0: f64, z1: f64, c: [u8; 3]) {
        let n = o.len();
        for i in 0..n {
            let (a, b) = (o[i], o[(i + 1) % n]);
            let q = [[a.0, a.1, z0], [b.0, b.1, z0], [b.0, b.1, z1], [a.0, a.1, z1]];
            self.tri([q[0], q[1], q[2]], c);
            self.tri([q[0], q[2], q[3]], c);
            if i > 0 && i + 1 < n {
                for z in [z0, z1] {
                    self.tri([[o[0].0, o[0].1, z], [a.0, a.1, z], [b.0, b.1, z]], c);
                }
            }
        }
    }
    fn rect(&mut self, x: (f64, f64), y: (f64, f64), z: (f64, f64), c: [u8; 3]) {
        self.prism(&[(x.0, y.0), (x.1, y.0), (x.1, y.1), (x.0, y.1)], z.0, z.1, c);
    }
    /// 양 끝이 둥근 팔
    fn arm(&mut self, a: (f64, f64), b: (f64, f64), r: f64, z: (f64, f64), c: [u8; 3]) {
        let t = (b.1 - a.1).atan2(b.0 - a.0);
        let mut o = vec![];
        for (p, s) in [(b, -90.0f64), (a, 90.0)] {
            for k in 0..=12 {
                let g = t + (s + k as f64 * 15.0).to_radians();
                o.push((p.0 + r * g.cos(), p.1 + r * g.sin()));
            }
        }
        self.prism(&o, z.0, z.1, c);
    }
}

pub fn render(v: &View, p: &Pose, w: u32, h: u32) -> RgbImage {
    let mut k = Canvas { img: RgbImage::from_pixel(w, h, Rgb([176, 182, 188])), z: vec![0.0; (w * h) as usize], v };
    // 작업대(크기는 예시)와 100 mm 간격 눈금
    k.rect((-800.0, 800.0), (-450.0, 850.0), (-30.0, -1.0), [70, 78, 92]);
    for i in -7..=7 {
        let x = i as f64 * 100.0;
        k.rect((x - 1.0, x + 1.0), (-400.0, 800.0), (-0.8, 0.0), [128, 138, 152]);
    }
    for i in -4..=8 {
        let y = i as f64 * 100.0;
        k.rect((-700.0, 700.0), (y - 1.0, y + 1.0), (-0.8, 0.0), [128, 138, 152]);
    }
    let (white, gray, dark) = ([226, 228, 226], [190, 194, 196], [60, 62, 66]);
    k.rect((-75.0, 75.0), (-160.0, 35.0), (0.0, 205.0), white);
    k.rect((-68.0, 68.0), (-160.0, -85.0), (205.0, 465.0), gray);
    k.rect((-68.0, 68.0), (-160.0, 65.0), (265.0, 465.0), white);
    let a = p.j1.to_radians();
    let e = (325.0 * a.cos(), 325.0 * a.sin());
    let s = p.xy();
    k.arm((0.0, 0.0), e, 50.0, (209.5, 259.5), white);
    k.arm(e, s, 67.0, (272.5, 340.0), white);
    let m = (e.0 * 0.45 + s.0 * 0.55, e.1 * 0.45 + s.1 * 0.55);
    k.arm(e, m, 62.0, (340.0, 465.0), white);
    // 배선 관: J1 위와 J2 위를 잇는 아치, 가장 높은 곳 700
    for i in 0..80 {
        let f = |i: i32| { let t = i as f64 / 80.0; (e.0 * t, e.1 * t, 465.0 + 215.0 * (std::f64::consts::PI * t).sin().sqrt()) };
        let (q, r) = (f(i), f(i + 1));
        k.arm((q.0, q.1), (r.0, r.1), 16.0, (q.2.min(r.2), q.2.max(r.2) + 20.0), [52, 54, 58]);
    }
    let tip = 180.5 - p.down;
    k.arm(s, (s.0 + 0.1, s.1), 10.0, (tip, tip + 410.0), [150, 154, 160]);
    // 끝단 브래킷과 전동 드라이버(크기는 예시): 축에서 218 mm
    let u = p.u.to_radians();
    let d = (s.0 + 218.0 * u.cos(), s.1 + 218.0 * u.sin());
    k.arm(s, d, 34.0, (tip, tip + 30.0), dark);
    k.arm(d, (d.0 + 0.1, d.1), 19.0, (tip - 60.0, tip + 150.0), [214, 120, 40]);
    k.arm(d, (d.0 + 0.1, d.1), 5.0, (tip - 110.0, tip - 60.0), [200, 200, 205]);
    k.img
}
