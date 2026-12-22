//! 사진의 점과 로봇 좌표(mm)를 잇는 평면 변환. 한 높이의 평면에서만 맞는다.
use serde::{Deserialize, Serialize};

#[derive(Clone, Serialize, Deserialize)]
pub struct Point {
    pub px: f64,
    pub py: f64,
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Homography {
    /// mm → 사진 점
    pub h: [f64; 9],
    pub range: (f64, f64, f64, f64),
    pub points: Vec<Point>,
    /// 맞춘 점에서 다시 잰 오차(사진 점 단위). 점이 4개면 항상 0 이라 정확도의 증거가 못 된다.
    pub max_err_px: f64,
    /// 맞출 때의 사진 크기. 해상도나 회전이 바뀌면 못 쓴다.
    pub size: (u32, u32),
}

fn apply(h: &[f64; 9], x: f64, y: f64) -> (f64, f64) {
    let w = h[6] * x + h[7] * y + h[8];
    ((h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w)
}

impl Homography {
    pub fn to_px(&self, x: f64, y: f64) -> (f64, f64) {
        apply(&self.h, x, y)
    }

    pub fn fit(points: Vec<Point>, size: (u32, u32)) -> Result<Self, String> {
        if points.len() < 4 {
            return Err("점이 4개 이상 필요합니다".into());
        }
        if points.iter().any(|p| ![p.px, p.py, p.x, p.y].iter().all(|v| v.is_finite() && v.abs() < 1e5)) {
            return Err("좌표 값이 이상합니다".into());
        }
        // 계산이 흔들리지 않게 mm 는 1/1000, 사진 점은 1/폭 으로 줄여 푼다.
        let s = size.0 as f64;
        let mut m = [[0.0; 9]; 8];
        for p in &points {
            let (x, y, u, v) = (p.x / 1000.0, p.y / 1000.0, p.px / s, p.py / s);
            for (row, t) in [([x, y, 1.0, 0.0, 0.0, 0.0, -u * x, -u * y], u), ([0.0, 0.0, 0.0, x, y, 1.0, -v * x, -v * y], v)] {
                for i in 0..8 {
                    for j in 0..8 {
                        m[i][j] += row[i] * row[j];
                    }
                    m[i][8] += row[i] * t;
                }
            }
        }
        let bad = "점들이 한 줄에 가깝거나 겹칩니다. 네 모서리처럼 넓게 벌려 찍으십시오";
        for i in 0..8 {
            let k = (i..8).max_by(|&a, &b| m[a][i].abs().total_cmp(&m[b][i].abs())).unwrap();
            m.swap(i, k);
            if m[i][i].abs() < 1e-10 {
                return Err(bad.into());
            }
            for r in 0..8 {
                if r != i {
                    let f = m[r][i] / m[i][i];
                    for c in i..9 {
                        m[r][c] -= f * m[i][c];
                    }
                }
            }
        }
        let g: Vec<f64> = (0..8).map(|i| m[i][8] / m[i][i]).collect();
        let k = 1000.0;
        let h = [g[0] * s / k, g[1] * s / k, g[2] * s, g[3] * s / k, g[4] * s / k, g[5] * s, g[6] / k, g[7] / k, 1.0];
        let max_err_px = points.iter().map(|p| { let q = apply(&h, p.x, p.y); (q.0 - p.px).hypot(q.1 - p.py) }).fold(0.0, f64::max);
        if !max_err_px.is_finite() {
            return Err(bad.into());
        }
        if max_err_px > s * 0.02 {
            return Err(format!("점들이 서로 맞지 않습니다(최대 {max_err_px:.0}점 어긋남). 좌표를 잘못 적은 점이 있는지 보십시오"));
        }
        let lo = |f: fn(&Point) -> f64| points.iter().map(f).fold(f64::MAX, f64::min);
        let hi = |f: fn(&Point) -> f64| points.iter().map(f).fold(f64::MIN, f64::max);
        let range = (lo(|p| p.x), hi(|p| p.x), lo(|p| p.y), hi(|p| p.y));
        Ok(Self { h, range, points, max_err_px, size })
    }

    pub fn inside(&self, x: f64, y: f64) -> bool {
        let r = self.range;
        x >= r.0 && x <= r.1 && y >= r.2 && y <= r.3
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn p(px: f64, py: f64, x: f64, y: f64) -> Point {
        Point { px, py, x, y }
    }

    #[test]
    fn recovers_a_tilted_view() {
        let t = [0.9, 0.05, 950.0, 0.03, -0.92, 800.0, 0.00002, 0.00005, 1.0];
        let pts = [(-400.0, 100.0), (400.0, 100.0), (400.0, 550.0), (-400.0, 550.0), (0.0, 300.0)];
        let v = pts.iter().map(|&(x, y)| { let q = apply(&t, x, y); p(q.0, q.1, x, y) }).collect();
        let h = Homography::fit(v, (1920, 1080)).unwrap();
        let (a, b) = (h.to_px(123.0, 456.0), apply(&t, 123.0, 456.0));
        assert!((a.0 - b.0).hypot(a.1 - b.1) < 0.01, "{a:?} {b:?}");
    }

    #[test]
    fn rejects_bad_points() {
        let row = (0..5).map(|i| p(i as f64 * 100.0, 50.0, i as f64 * 100.0, 0.0)).collect();
        assert!(Homography::fit(row, (1920, 1080)).is_err());
        let wrong = vec![p(0., 0., 0., 0.), p(500., 0., 500., 0.), p(500., 500., 500., 500.), p(0., 500., 0., 500.), p(250., 250., 50., 400.)];
        assert!(Homography::fit(wrong, (1920, 1080)).is_err());
    }
}
