//! 렌더 시트 (A3 가로): 정면·상면·측면 단면·등각·상세 단면 + BOM + 사양 메모. render.py 를 옮긴 것.
use crate::draw::{Axes, Canvas, TextStyle, HA, VA};
use crate::raster::{cross, dot, render, unit, Image, PartMesh, View, V3};

pub struct BomRow {
    pub n: usize,
    pub no: String,
    pub kr: String,
    pub mat: String,
    pub prc: String,
    pub kind: String,
    pub col: String,
    pub qty: usize,
    pub mass_g: f64,
    pub size: String,
}

pub struct SheetInput<'a> {
    pub prd: &'a str,
    pub l: f64,
    pub meshes: &'a [PartMesh], // 조립 위치의 모든 솔리드 (상대품 포함)
    pub bom: &'a [BomRow],
    pub total_g: f64,
    pub interf: usize,
}

const SW: f64 = 420.0;
const SH: f64 = 297.0;
const BL: &str = "#0b4f9e";
const K: &str = "#000000";

struct Placed<'a> { c: &'a mut Canvas, a: Axes }
impl Placed<'_> {
    fn dim(&mut self, p1: (f64, f64), p2: (f64, f64), txt: &str, dx: f64, dy: f64, fs: f64, ha: HA, va: VA, rot: bool) {
        let (a, b) = (self.a.p(p1.0, p1.1), self.a.p(p2.0, p2.1));
        self.c.arrow(a, b, BL, 0.6, 2);
        let (x, y) = self.a.p((p1.0 + p2.0) / 2.0 + dx, (p1.1 + p2.1) / 2.0 + dy);
        let st = TextStyle::new(fs).color(BL);
        if rot {
            let v = if ha == HA::Left { VA::Top } else { VA::Bottom };
            self.c.text(x, y, txt, &st.ha(HA::Center).va(v).rot(90.0));
        } else {
            self.c.text(x, y, txt, &st.ha(ha).va(va));
        }
    }
    fn note(&mut self, xy: (f64, f64), xt: (f64, f64), txt: &str, fs: f64, col: &str) {
        let (tx, ty) = self.a.p(xt.0, xt.1);
        let bb = self.c.text(tx, ty, txt, &TextStyle::new(fs).color(col).va(VA::Center).bg("#ffffff", 0.88, 0.6));
        let to = self.a.p(xy.0, xy.1);
        self.c.leader(bb, to, col, 0.6);
    }
}

/// 그림을 시트에 놓는다. (x, y) 는 왼쪽 아래 (mm, 아래에서 위로), scale 은 mm/mm.
fn place<'a>(c: &'a mut Canvas, img: &Image, ext: [f64; 4], x: f64, y: f64, scale: f64, title: &str) -> Result<Placed<'a>, String> {
    let (w, h) = ((ext[1] - ext[0]) * scale, (ext[3] - ext[2]) * scale);
    c.image_png(x, SH - y - h, w, h, &img.to_png()?);
    c.text(x + 1.0, SH - (y + h + 1.2), title, &TextStyle::new(9.5).bold().va(VA::Bottom));
    Ok(Placed { c, a: Axes::new(x, SH - y, ext[0], ext[2], scale) })
}

pub fn run(inp: &SheetInput, out: &str) -> Result<(), String> {
    let t0 = std::time::Instant::now();
    let (x, y, z): (V3, V3, V3) = ([1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]);
    let ext_f = [-50.0, 270.0, -112.0, 190.0];
    let ext_t = [-50.0, 270.0, -50.0, 54.0];
    let ext_s = [-50.0, 54.0, -10.0, 100.0];
    let ext_d = [-50.0, 50.0, -49.0, 55.0];
    let img_f = render(inp.meshes, &View { r: x, u: z, f: [0.0, 1.0, 0.0], ext: ext_f, ppm: 6.0, ss: 2, clip: None });
    let img_t = render(inp.meshes, &View { r: x, u: y, f: [0.0, 0.0, -1.0], ext: ext_t, ppm: 6.0, ss: 2, clip: None });
    // 축 중심 단면: x <= 0 만 남김 (보는 방향 −X 의 깊이는 −x)
    let img_s = render(inp.meshes, &View { r: y, u: z, f: [-1.0, 0.0, 0.0], ext: ext_s, ppm: 6.0, ss: 2, clip: Some(0.0) });
    // 높이 15 단면: z <= 15 만 남김 (보는 방향 −Z 의 깊이는 −z)
    let img_d = render(inp.meshes, &View { r: x, u: y, f: [0.0, 0.0, -1.0], ext: ext_d, ppm: 12.0, ss: 2, clip: Some(-15.0) });
    let fi: V3 = [1.0, 1.0, -1.0];
    let ri = unit(cross(fi, z));
    let ui = unit(cross(ri, fi));
    let (mut u0, mut u1, mut v0, mut v1) = (f64::INFINITY, f64::NEG_INFINITY, f64::INFINITY, f64::NEG_INFINITY);
    for m in inp.meshes {
        for p in &m.pos {
            let (pu, pv) = (dot(*p, ri), dot(*p, ui));
            u0 = u0.min(pu); u1 = u1.max(pu); v0 = v0.min(pv); v1 = v1.max(pv);
        }
    }
    let ext_i = [u0 - 6.0, u1 + 6.0, v0 - 6.0, v1 + 6.0];
    let img_i = render(inp.meshes, &View { r: ri, u: ui, f: fi, ext: ext_i, ppm: 5.0, ss: 2, clip: None });
    println!("렌더 시간 {:.2} s  정면 {}x{}  등각 {}x{}", t0.elapsed().as_secs_f64(), img_f.w, img_f.h, img_i.w, img_i.h);
    for (n, im) in [("정면", &img_f), ("상면", &img_t), ("측면단면", &img_s), ("상세단면", &img_d), ("등각", &img_i)] {
        let p = format!("{out}/뷰_{n}.png");
        std::fs::write(&p, im.to_png()?).map_err(|e| format!("{p}: {e}"))?;
    }

    // ---------------- 시트 합성 (A3 가로) ----------------
    let mut c = Canvas::new_mm(SW, SH);
    c.rect(4.0, 4.0, SW - 8.0, SH - 8.0, None, Some(K), 1.2, 1.0);
    let l = inp.l;
    // 상면
    {
        let mut a = place(&mut c, &img_t, ext_t, 8.0, 230.0, 0.5, "상면도 (외관, 척도 1:2)")?;
        a.dim((-41.0, -48.0), (259.0, -48.0), "300", 0.0, 0.5, 7.5, HA::Center, VA::Bottom, false);
    }
    // 정면
    {
        let mut a = place(&mut c, &img_f, ext_f, 8.0, 73.0, 0.5, "정면도 (외관, 척도 1:2)")?;
        a.dim((0.0, 60.0), (l, 60.0), &format!("축–드라이버 중심거리 {:.0} (가정)", l), 0.0, 1.0, 7.5, HA::Center, VA::Bottom, false);
        a.dim((-29.0, -14.0), (29.0, -14.0), "58", 0.0, -1.0, 7.5, HA::Center, VA::Top, false);
        a.dim((-41.0, -14.0), (-29.0, -14.0), "12", 0.0, -1.0, 7.5, HA::Center, VA::Top, false);
        a.dim((-46.0, 0.0), (-46.0, 30.0), "30", -1.5, 0.0, 7.5, HA::Right, VA::Center, true);
        a.note((0.0, 15.0), (40.0, -50.0), "고정 볼트 M8×30\n(반대쪽 면, 축 끝에서 15)", 7.5, K);
        a.note((0.0, 75.0), (40.0, 110.0), "로봇 축 ø20 (상대품)\n스토퍼 ø40", 7.5, K);
        a.note((l - 17.0, 140.0), (l - 110.0, 150.0), "전동 드라이버 (상대품, 외형 추정)", 7.5, K);
        a.note((120.0, 15.0), (95.0, -30.0), "탄소판 30 × 300 × 6T", 7.5, K);
    }
    // 측면 단면
    {
        let mut a = place(&mut c, &img_s, ext_s, 172.0, 73.0 + (ext_s[2] - ext_f[2]) * 0.5, 0.5, "우측면도 (축 중심 단면, 1:2)")?;
        a.dim((-35.0, -6.0), (35.0, -6.0), "70", 0.0, -0.5, 7.5, HA::Center, VA::Top, false);
    }
    // 등각
    let si = (180.0 / (ext_i[1] - ext_i[0])).min(118.0 / (ext_i[3] - ext_i[2]));
    place(&mut c, &img_i, ext_i, 232.0, 150.0, si, "등각도 (척도 없음)")?;
    // 상세 단면
    {
        let mut a = place(&mut c, &img_d, ext_d, 232.0, 8.0, 1.0, "축 클램프 상세 단면 (높이 15에서 자름, 척도 1:1)")?;
        a.dim((-37.0, -46.0), (37.0, -46.0), "74", 0.0, 0.3, 7.5, HA::Center, VA::Bottom, false);
        a.dim((-29.0, 51.5), (29.0, 51.5), "볼트 피치 58", 0.0, 0.3, 7.5, HA::Center, VA::Bottom, false);
        a.dim((-44.0, 1.0), (-44.0, 29.0), "28", -0.8, 0.0, 7.5, HA::Right, VA::Center, true);
        a.dim((44.0, -29.0), (44.0, 29.0), "판 안쪽 58", 0.8, 0.0, 7.5, HA::Left, VA::Center, true);
        a.note((7.2, -7.2), (16.0, -20.0), "축 홈 ø20.3", 7.0, K);
        a.note((7.0, 26.0), (9.0, 14.0), "사각 너트 M8\n포켓 14.6×14.6×6.3", 7.0, "#a12622");
        a.note((-2.0, 9.0), (-24.0, 14.0), "D컷 (평면부)", 7.0, K);
        a.note((-18.0, 0.0), (-26.0, -10.0), "블록 사이 틈 2", 7.0, K);
        a.note((0.0, 41.0), (9.0, 47.0), "고정 볼트 M8×30", 7.0, "#5b2c83");
    }
    // 제목
    c.text(SW / 2.0, 9.0, &format!("{}   로봇 끝단 드라이버 브래킷 조립도   Rev A", inp.prd), &TextStyle::new(14.0).bold().ha(HA::Center).va(VA::Center));
    c.text(SW - 8.0, 9.0, "㈜스타웍스  2026-12-19  단위 mm  제3각법", &TextStyle::new(8.0).ha(HA::Right).va(VA::Center));
    // BOM
    let cols: [(&str, f64); 9] = [("번호", 8.0), ("색", 8.0), ("품번", 60.0), ("품명", 38.0), ("재질", 26.0), ("공정", 22.0), ("수량", 9.0), ("질량 g/개", 15.0), ("구분", 30.0)];
    let (x0, ytop, rh) = (8.0, 66.0, 5.0);
    c.text(x0 + 1.0, SH - (ytop + 1.2), "BOM (상대품 제외)", &TextStyle::new(9.5).bold().va(VA::Bottom));
    let mut xx = x0;
    for (name, w) in cols {
        c.rect(xx, SH - ytop, w, rh, Some("#d9d9d9"), Some(K), 0.6, 1.0);
        c.text(xx + w / 2.0, SH - (ytop - rh / 2.0), name, &TextStyle::new(7.5).bold().ha(HA::Center).va(VA::Center));
        xx += w;
    }
    for (ri_, b) in inp.bom.iter().enumerate() {
        let kd = if b.no.starts_with("PRT-PHD01") || b.no.starts_with("PRT-PHD02") { "신규 출력" }
            else if b.prc == "3DP-FDM" { "기존 출력물" }
            else if b.no.contains("5H") { "기존 + ø9 구멍 추가" }
            else if b.kind == "MAKE" { "기존" }
            else { "구매품" };
        let row = [b.n.to_string(), b.col.clone(), b.no.clone(), b.kr.clone(), b.mat.clone(), b.prc.clone(), b.qty.to_string(), format!("{:.1}", b.mass_g), kd.to_string()];
        let yb = ytop - rh * (ri_ as f64 + 2.0); // 칸의 아래쪽 (아래에서 위로 잰 값)
        let mut xx = x0;
        for ((name, w), val) in cols.iter().zip(row.iter()) {
            if *name == "색" {
                c.rect(xx, SH - yb - rh, *w, rh, Some(val), Some(K), 0.5, 1.0);
            } else {
                c.rect(xx, SH - yb - rh, *w, rh, Some("#ffffff"), Some(K), 0.5, 1.0);
                c.text(xx + w / 2.0, SH - (yb + rh / 2.0), val, &TextStyle::new(7.0).ha(HA::Center).va(VA::Center));
            }
            xx += w;
        }
    }
    // 사양 메모
    let memo = [
        "주요 사양".to_string(),
        "· 로봇: EPSON T6-B602S, 축 ø20 h7 × 길이 30".to_string(),
        "· 외형(상대품 제외): 300 × 93 × 30".to_string(),
        format!("· 조립 질량: 약 {:.2} kg (드라이버 제외,", inp.total_g / 1000.0),
        "  출력물 속 채움 100 % 기준)".to_string(),
        "· 신규 출력: 축 블록 2종 (PHD01, PHD02)".to_string(),
        "· 추가 가공: 탄소판 CLM01 가운데 ø9 구멍 1개".to_string(),
        format!("· 간섭 검사: {}건 (상대품 포함)", inp.interf),
        "· 가정: 끝 구멍 여유 12, 드라이버 외형과".to_string(),
        "  잡는 지름 ø22, 출력 재질 PLA".to_string(),
        "· 개념 모델(Rev A)이며 제작 도면이 아님".to_string(),
    ];
    for (i, t) in memo.iter().enumerate() {
        let st = if i == 0 { TextStyle::new(9.5).bold() } else { TextStyle::new(7.6) };
        c.text(338.0, SH - (104.0 - i as f64 * 5.6), t, &st.va(VA::Center));
    }
    c.rect(336.0, SH - 40.0 - 69.0, 78.0, 69.0, None, Some(K), 0.6, 1.0);
    let png = format!("{out}/{}_렌더시트.png", inp.prd);
    let pdf = format!("{out}/{}_렌더시트.pdf", inp.prd);
    let (w, h) = c.save_png(&png, 200.0)?;
    c.save_pdf(&pdf)?;
    println!("sheet ok  {png} ({w}x{h})  {pdf}");
    Ok(())
}
