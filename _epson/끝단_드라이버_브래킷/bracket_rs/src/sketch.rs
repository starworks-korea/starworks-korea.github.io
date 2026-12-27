//! 확인용 약도 (상면도 + 정면도). sketch.py 를 옮긴 것. 치수 값과 배치는 그대로다.
use crate::draw::{Axes, Canvas, TextStyle, HA, VA};
use std::f64::consts::PI;

const L: f64 = 218.0;
const E: f64 = 12.0;
const BLUE: &str = "#0b4f9e";
const K: &str = "#000000";
const C_PL: &str = "#3a3a3a";
const C_BK: &str = "#9aa7b5";
const C_BO: &str = "#c9a227";
const C_SH: &str = "#cfd4da";
const C_DR: &str = "#7fb3d5";
const C_NUT: &str = "#d9534f";

struct View<'a> { c: &'a mut Canvas, a: Axes }
impl View<'_> {
    fn rect(&mut self, x: f64, y: f64, w: f64, h: f64, fc: &str, ec: &str, lw: f64, alpha: f64) {
        let (px, py) = self.a.p(x, y + h);
        self.c.rect(px, py, w * self.a.s, h * self.a.s, Some(fc), Some(ec), lw, alpha);
    }
    fn circle(&mut self, x: f64, y: f64, r: f64, fc: &str, ec: &str, lw: f64, alpha: f64) {
        let (px, py) = self.a.p(x, y);
        self.c.circle(px, py, r * self.a.s, Some(fc), Some(ec), lw, alpha);
    }
    fn poly(&mut self, pts: &[(f64, f64)], fc: &str, ec: &str, lw: f64) {
        let p: Vec<_> = pts.iter().map(|&(x, y)| self.a.p(x, y)).collect();
        self.c.polygon(&p, Some(fc), Some(ec), lw, 1.0);
    }
    fn center_line(&mut self, p1: (f64, f64), p2: (f64, f64)) {
        let (a, b) = (self.a.p(p1.0, p1.1), self.a.p(p2.0, p2.1));
        self.c.line(&[a, b], "#808080", 0.5, Some(&[3.2, 0.8, 0.5, 0.8]));
    }
    /// 치수선. rot=true 면 글을 세로로 쓴다(off 는 x 쪽), 아니면 가로(off 는 y 쪽).
    fn dim(&mut self, p1: (f64, f64), p2: (f64, f64), txt: &str, off: f64, ha: HA, va: VA, rot: bool) {
        let (a, b) = (self.a.p(p1.0, p1.1), self.a.p(p2.0, p2.1));
        self.c.arrow(a, b, BLUE, 0.8, 2);
        let (mx, my) = ((p1.0 + p2.0) / 2.0, (p1.1 + p2.1) / 2.0);
        let st = TextStyle::new(10.0).color(BLUE);
        if rot {
            // matplotlib 의 (ha, va=center, rotation=90): 돌린 글 상자의 왼쪽/오른쪽 변이 기준점에 온다
            let (x, y) = self.a.p(mx + off, my);
            let v = if ha == HA::Left { VA::Top } else { VA::Bottom };
            self.c.text(x, y, txt, &st.ha(HA::Center).va(v).rot(90.0));
        } else {
            let (x, y) = self.a.p(mx, my + off);
            self.c.text(x, y, txt, &st.ha(ha).va(va));
        }
    }
    fn note(&mut self, txt: &str, xy: (f64, f64), xt: (f64, f64), color: &str) {
        let (tx, ty) = self.a.p(xt.0, xt.1);
        let bb = self.c.text(tx, ty, txt, &TextStyle::new(10.0).color(color));
        let to = self.a.p(xy.0, xy.1);
        self.c.leader(bb, to, color, 1.0);
    }
    fn label(&mut self, x: f64, y: f64, txt: &str, st: &TextStyle) {
        let (px, py) = self.a.p(x, y);
        self.c.text(px, py, txt, st);
    }
}

fn vblock(v: &mut View, cx: f64, s: f64, round: bool) {
    let (y0, y1) = (1.0 * s, 29.0 * s);
    let pts: Vec<(f64, f64)> = if !round {
        vec![(cx - 37.0, y0), (cx - 21.0, y0), (cx - 4.5, y0 + 10.0 * s), (cx + 4.5, y0 + 10.0 * s), (cx + 21.0, y0), (cx + 37.0, y0), (cx + 37.0, y1), (cx - 37.0, y1)]
    } else {
        let (t0, t1) = if s > 0.0 { (PI, 0.0) } else { (PI, 2.0 * PI) };
        let arc: Vec<(f64, f64)> = (0..40)
            .map(|i| t0 + (t1 - t0) * i as f64 / 39.0)
            .map(|a| (cx + 10.15 * a.cos(), 10.15 * a.sin()))
            .filter(|&(_, y)| y.abs() >= 1.0)
            .collect();
        let mut p = vec![(cx - 37.0, y0), (arc[0].0, y0)];
        p.extend(arc.iter().cloned());
        p.extend([(arc[arc.len() - 1].0, y0), (cx + 37.0, y0), (cx + 37.0, y1), (cx - 37.0, y1)]);
        p
    };
    v.poly(&pts, C_BK, K, 0.8);
}

pub fn run(out: &str) -> Result<(), String> {
    // 16.5 × 13.5 인치, 110 dpi
    let mut c = Canvas::new_px(1815.0, 1485.0, 110.0);
    let s = 3.0; // 픽셀 / mm (두 그림 같은 배율)
    let left = (1815.0 - 403.0 * s) / 2.0;
    let a1 = Axes::new(left, 57.0 + 208.0 * s, -100.0, -100.0, s);
    let a2 = Axes::new(left, 57.0 + 208.0 * s + 30.0 + 248.0 * s, -100.0, -98.0, s);
    let e = E;

    // ---------- 상면도 (위에서 본 그림) ----------
    {
        let mut v = View { c: &mut c, a: a1 };
        for sg in [1.0, -1.0] {
            v.rect(-29.0 - e, if sg > 0.0 { 29.0 } else { -35.0 }, 300.0, 6.0, C_PL, K, 0.8, 1.0);
        }
        for sg in [1.0, -1.0] {
            vblock(&mut v, 0.0, sg, true);
            vblock(&mut v, L, sg, false);
        }
        for cx in [0.0, L] {
            for dx in [-29.0, 29.0] {
                v.rect(cx + dx - 4.0, -35.0 - 8.0, 8.0, 85.0 + 8.0, C_BO, K, 0.6, 1.0); // 볼트 몸통(머리 포함 표시)
                v.rect(cx + dx - 6.5, -35.0 - 8.0, 13.0, 8.0, C_BO, K, 0.6, 1.0); // 머리
                v.rect(cx + dx - 6.5, 35.0 + 1.6, 13.0, 6.5, "#e2c65a", K, 0.6, 1.0); // 너트
            }
        }
        // 축 (D컷이 +Y 를 향함)
        let shaft: Vec<(f64, f64)> = (0..200).map(|i| 2.0 * PI * i as f64 / 199.0).map(|t| (10.0 * t.cos(), (10.0 * t.sin()).min(9.0))).collect();
        v.poly(&shaft, C_SH, K, 1.0);
        v.circle(0.0, 0.0, 7.0, "#ffffff", K, 0.6, 1.0);
        // 사각 너트 + 고정 볼트
        v.rect(-7.0, 23.0, 14.0, 6.0, C_NUT, K, 0.8, 1.0);
        v.rect(-4.0, 9.0, 8.0, 35.0 + 14.0 - 9.0, C_BO, K, 0.6, 0.9);
        v.rect(-6.5, 35.0 + 6.0, 13.0, 8.0, C_BO, K, 0.6, 1.0);
        // 드라이버
        v.circle(L, 0.0, 11.7, C_DR, K, 1.0, 1.0);
        v.center_line((-60.0, 0.0), (L + 60.0, 0.0));
        for cx in [0.0, L] { v.center_line((cx, -62.0), (cx, 62.0)); }
        v.dim((-29.0 - e, -66.0), (300.0 - 29.0 - e, -66.0), "판 길이 300 (두께 6, 폭 30, 2장)", -1.5, HA::Center, VA::Top, false);
        v.dim((0.0, -54.0), (L, -54.0), &format!("축–드라이버 중심거리 약 {} (끝 구멍 여유 {} 가정 ①)", L, e), 1.0, HA::Center, VA::Bottom, false);
        v.dim((-29.0, 58.0), (29.0, 58.0), "볼트 피치 58", 1.0, HA::Center, VA::Bottom, false);
        v.dim((L - 29.0, 58.0), (L + 29.0, 58.0), "볼트 피치 58", 1.0, HA::Center, VA::Bottom, false);
        v.dim((L - 37.0, 66.0), (L + 37.0, 66.0), "블록 74", 1.0, HA::Center, VA::Bottom, false);
        v.dim((L + 48.0, -29.0), (L + 48.0, 29.0), "판 안쪽 간격 58", 2.0, HA::Left, VA::Center, true);
        v.dim((L + 62.0, -35.0), (L + 62.0, 35.0), "바깥 70", 2.0, HA::Left, VA::Center, true);
        v.dim((-52.0, 1.0), (-52.0, 29.0), "블록 28", -2.0, HA::Right, VA::Center, true);
        v.note("사각 너트 M8 (14×14×6)\n판과 블록 사이 포켓", (7.0, 26.0), (48.0, 84.0), "#a12622");
        v.note("고정 볼트 M8 → 축 평면부(D컷) 누름\n판 가운데 구멍 ø9 추가 필요", (0.0, 46.0), (-95.0, 84.0), "#7a5c00");
        v.note("로봇 축 ø20 h7\n(평면부 1 mm, 속구멍 ø14)", (-8.0, -6.0), (-98.0, -78.0), K);
        v.note("축 쪽 블록: 반원 홈 ø20 (추천안 ②)", (-30.0, -15.0), (-98.0, -92.0), K);
        v.note("전동 드라이버\n(잡는 지름 ø23 내외 추정 ③)", (L + 8.0, -8.0), (L - 70.0, -84.0), K);
        v.note("드라이버 쪽 블록: V홈\n(입구 42, 깊이 10, 바닥 9)", (L - 25.0, 12.0), (L - 60.0, 84.0), K);
        v.note("렌치볼트 M8×85 + 너트 (4곳)", (29.0, -40.0), (50.0, -84.0), K);
        v.label(-95.0, 100.0, "상면도 (위에서 본 그림)", &TextStyle::new(13.0).bold());
    }
    // ---------- 정면도 (옆에서 본 그림) ----------
    {
        let mut v = View { c: &mut c, a: a2 };
        v.rect(-20.0, 30.0, 40.0, 15.0, "#e9ecef", K, 0.8, 1.0); // 스토퍼 ø40
        v.rect(-10.0, 45.0, 20.0, 25.0, C_SH, K, 0.8, 1.0); // 축 위쪽
        v.rect(-10.0, 0.0, 20.0, 30.0, C_SH, K, 0.8, 1.0); // 축 30 구간(가려짐)
        v.rect(-45.0, 58.0, 90.0, 22.0, "#3b55a5", K, 0.8, 1.0); // 로봇 팔 끝
        v.rect(-29.0 - e, 0.0, 300.0, 30.0, C_PL, K, 0.8, 0.92);
        for cx in [0.0, L] {
            for dx in [-29.0, 29.0] {
                v.circle(cx + dx, 15.0, 6.5, C_BO, K, 0.6, 1.0);
                v.circle(cx + dx, 15.0, 2.5, "#555555", K, 0.4, 1.0);
            }
        }
        v.circle(0.0, 15.0, 6.5, C_BO, "#a12622", 1.4, 1.0);
        // 드라이버 외형(추정)
        v.rect(L - 17.0, 30.0, 34.0, 75.0, "#444444", K, 0.8, 1.0); // 손잡이
        v.rect(L - 19.0, 105.0, 38.0, 35.0, "#8d949b", K, 0.8, 1.0);
        v.rect(L - 11.7, 0.0, 23.4, 30.0, C_DR, K, 0.8, 0.5);
        v.rect(L - 15.0, -45.0, 30.0, 45.0, "#cfd4da", K, 0.8, 1.0); // 클러치부
        v.rect(L - 9.0, -75.0, 18.0, 30.0, "#cfd4da", K, 0.8, 1.0);
        v.rect(L - 3.0, -92.0, 6.0, 17.0, "#aaaaaa", K, 0.8, 1.0);
        v.center_line((0.0, -30.0), (0.0, 85.0));
        v.center_line((L, -98.0), (L, 146.0));
        v.label(0.0, 69.0, "로봇 2번 팔 끝", &TextStyle::new(10.0).color("#ffffff").ha(HA::Center).va(VA::Center));
        v.dim((L + 50.0, 0.0), (L + 50.0, 30.0), "판 폭 30 = 축 길이 30 = 블록 높이 30", 3.0, HA::Left, VA::Center, true);
        v.dim((-29.0 - e, -12.0), (-29.0, -12.0), &format!("{} ①", e), -1.5, HA::Center, VA::Top, false);
        v.dim((-29.0, -12.0), (29.0, -12.0), "58", -1.5, HA::Center, VA::Top, false);
        v.note("기계 스토퍼 ø40 (로봇 부품)", (-20.0, 38.0), (-98.0, 40.0), K);
        v.note("탄소판(CFRP) 6T, 앞뒤 2장", (120.0, 8.0), (70.0, -40.0), K);
        v.note("고정 볼트 중심: 축 끝에서 15\n(평면부 구간 10~20의 가운데)", (0.0, 15.0), (-98.0, -45.0), "#a12622");
        v.note("드라이버 외형은 사진 추정 ③", (L - 19.0, 120.0), (L - 125.0, 120.0), K);
        v.label(-95.0, 135.0, "정면도 (옆에서 본 그림)", &TextStyle::new(13.0).bold());
        v.label(-95.0, -90.0, "①②③ 은 확인 질문 번호입니다.  단위 mm.  확인용 약도이며 모델·제작 도면이 아닙니다.", &TextStyle::new(10.0).color("#555555"));
    }
    c.text(1815.0 / 2.0, 1485.0 * (1.0 - 0.985), "로봇 끝단 드라이버 브래킷 — 이해한 구조 확인용 약도 (EPSON T6-B602S)", &TextStyle::new(15.0).bold().ha(HA::Center).va(VA::Top));
    let (w, h) = c.save_png(out, 110.0)?;
    println!("ok {out} ({w}x{h})");
    Ok(())
}
