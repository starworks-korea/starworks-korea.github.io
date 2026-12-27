//! 2D 그림 도구: SVG 로 그려서 PNG(resvg)와 PDF(svg2pdf)로 낸다. 글꼴은 나눔고딕을 실행 파일에 넣어 둔다.
//! 좌표는 캔버스 단위(픽셀 또는 mm), y 는 아래쪽이 +. 선 굵기와 글자 크기는 포인트(pt)로 준다.
use base64::Engine;
use std::fmt::Write as _;
use std::sync::Arc;

static FONT_REG: &[u8] = include_bytes!("../fonts/NanumGothic-Regular.ttf");
static FONT_BOLD: &[u8] = include_bytes!("../fonts/NanumGothic-Bold.ttf");

#[derive(Clone, Copy, PartialEq)]
pub enum HA { Left, Center, Right }
#[derive(Clone, Copy, PartialEq)]
pub enum VA { Top, Center, Baseline, Bottom }

#[derive(Clone)]
pub struct TextStyle {
    pub size: f64,           // pt
    pub bold: bool,
    pub color: String,
    pub ha: HA,
    pub va: VA,
    pub rot: f64,            // 도, 반시계 +
    pub bg: Option<(String, f64, f64)>, // 바탕 (색, 불투명도, 여백 pt)
}
impl TextStyle {
    pub fn new(size: f64) -> Self {
        TextStyle { size, bold: false, color: "#000000".into(), ha: HA::Left, va: VA::Baseline, rot: 0.0, bg: None }
    }
    pub fn bold(mut self) -> Self { self.bold = true; self }
    pub fn color(mut self, c: &str) -> Self { self.color = c.into(); self }
    pub fn ha(mut self, a: HA) -> Self { self.ha = a; self }
    pub fn va(mut self, a: VA) -> Self { self.va = a; self }
    pub fn rot(mut self, r: f64) -> Self { self.rot = r; self }
    pub fn bg(mut self, c: &str, alpha: f64, pad: f64) -> Self { self.bg = Some((c.into(), alpha, pad)); self }
}

/// 글 상자 (캔버스 단위, 돌리기 전 기준)
#[derive(Clone, Copy, Debug)]
pub struct BBox { pub x0: f64, pub y0: f64, pub x1: f64, pub y1: f64 }
impl BBox {
    pub fn center(&self) -> (f64, f64) { ((self.x0 + self.x1) / 2.0, (self.y0 + self.y1) / 2.0) }
}

pub struct Canvas {
    pub w: f64,
    pub h: f64,
    mm: bool,
    /// 1 pt 가 캔버스 단위로 얼마인지
    pub pt: f64,
    out: String,
    reg: ttf_parser::Face<'static>,
    bold: ttf_parser::Face<'static>,
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}
fn n(x: f64) -> String {
    let s = format!("{:.3}", x);
    let s = s.trim_end_matches('0').trim_end_matches('.');
    if s == "-0" { "0".into() } else { s.into() }
}

impl Canvas {
    /// 픽셀 캔버스. dpi 는 pt → 픽셀 환산에 쓴다.
    pub fn new_px(w: f64, h: f64, dpi: f64) -> Self { Self::new(w, h, false, dpi / 72.0) }
    /// mm 캔버스 (도면 시트).
    pub fn new_mm(w: f64, h: f64) -> Self { Self::new(w, h, true, 25.4 / 72.0) }
    fn new(w: f64, h: f64, mm: bool, pt: f64) -> Self {
        Canvas {
            w, h, mm, pt, out: String::new(),
            reg: ttf_parser::Face::parse(FONT_REG, 0).expect("글꼴"),
            bold: ttf_parser::Face::parse(FONT_BOLD, 0).expect("글꼴"),
        }
    }
    fn paint(fill: Option<&str>, stroke: Option<&str>, lw: f64, alpha: f64) -> String {
        let mut s = format!(" fill=\"{}\"", fill.unwrap_or("none"));
        if let Some(c) = stroke { let _ = write!(s, " stroke=\"{}\" stroke-width=\"{}\"", c, n(lw)); }
        if alpha < 1.0 { let _ = write!(s, " fill-opacity=\"{}\"", n(alpha)); }
        s
    }
    /// 사각형 (x, y 는 왼쪽 위). lw 는 pt.
    pub fn rect(&mut self, x: f64, y: f64, w: f64, h: f64, fill: Option<&str>, stroke: Option<&str>, lw: f64, alpha: f64) {
        let _ = writeln!(self.out, "<rect x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\"{}/>", n(x), n(y), n(w), n(h), Self::paint(fill, stroke, lw * self.pt, alpha));
    }
    pub fn circle(&mut self, cx: f64, cy: f64, r: f64, fill: Option<&str>, stroke: Option<&str>, lw: f64, alpha: f64) {
        let _ = writeln!(self.out, "<circle cx=\"{}\" cy=\"{}\" r=\"{}\"{}/>", n(cx), n(cy), n(r), Self::paint(fill, stroke, lw * self.pt, alpha));
    }
    pub fn polygon(&mut self, pts: &[(f64, f64)], fill: Option<&str>, stroke: Option<&str>, lw: f64, alpha: f64) {
        let p: Vec<String> = pts.iter().map(|(x, y)| format!("{},{}", n(*x), n(*y))).collect();
        let _ = writeln!(self.out, "<polygon points=\"{}\" stroke-linejoin=\"round\"{}/>", p.join(" "), Self::paint(fill, stroke, lw * self.pt, alpha));
    }
    /// 꺾은선. dash 는 pt 단위의 (선, 틈, ...) 목록.
    pub fn line(&mut self, pts: &[(f64, f64)], stroke: &str, lw: f64, dash: Option<&[f64]>) {
        let p: Vec<String> = pts.iter().map(|(x, y)| format!("{},{}", n(*x), n(*y))).collect();
        let d = match dash {
            Some(d) => format!(" stroke-dasharray=\"{}\"", d.iter().map(|v| n(v * self.pt)).collect::<Vec<_>>().join(" ")),
            None => String::new(),
        };
        let _ = writeln!(self.out, "<polyline points=\"{}\" fill=\"none\" stroke=\"{}\" stroke-width=\"{}\"{}/>", p.join(" "), stroke, n(lw * self.pt), d);
    }
    /// PNG 그림을 넣는다.
    pub fn image_png(&mut self, x: f64, y: f64, w: f64, h: f64, png: &[u8]) {
        let b = base64::engine::general_purpose::STANDARD.encode(png);
        let _ = writeln!(self.out, "<image x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\" preserveAspectRatio=\"none\" xlink:href=\"data:image/png;base64,{}\"/>", n(x), n(y), n(w), n(h), b);
    }
    fn face(&self, bold: bool) -> &ttf_parser::Face<'static> { if bold { &self.bold } else { &self.reg } }
    /// 한 줄의 너비 (캔버스 단위)
    pub fn line_width(&self, s: &str, size_pt: f64, bold: bool) -> f64 {
        let f = self.face(bold);
        let upm = f.units_per_em() as f64;
        let mut adv = 0.0;
        for ch in s.chars() {
            let g = f.glyph_index(ch).or_else(|| f.glyph_index('?'));
            adv += g.and_then(|g| f.glyph_hor_advance(g)).unwrap_or(f.units_per_em() / 2) as f64;
        }
        adv / upm * size_pt * self.pt
    }
    /// 글을 쓴다. (x, y) 는 정렬 기준점. 여러 줄은 '\n'. 글 상자를 돌려준다(돌리기 전 기준).
    pub fn text(&mut self, x: f64, y: f64, s: &str, st: &TextStyle) -> BBox {
        let size = st.size * self.pt;
        let f = self.face(st.bold);
        let upm = f.units_per_em() as f64;
        let asc = f.ascender() as f64 / upm * size;
        let desc = -(f.descender() as f64) / upm * size;
        let lh = size * 1.2;
        let lines: Vec<&str> = s.split('\n').collect();
        let widths: Vec<f64> = lines.iter().map(|l| self.line_width(l, st.size, st.bold)).collect();
        let wmax = widths.iter().cloned().fold(0.0, f64::max);
        let htot = asc + desc + lh * (lines.len() as f64 - 1.0);
        // 글 상자의 왼쪽 위
        let bx = match st.ha { HA::Left => x, HA::Center => x - wmax / 2.0, HA::Right => x - wmax };
        let by = match st.va {
            VA::Top => y,
            VA::Center => y - htot / 2.0,
            VA::Bottom => y - htot,
            VA::Baseline => y - asc - lh * (lines.len() as f64 - 1.0),
        };
        let bb = BBox { x0: bx, y0: by, x1: bx + wmax, y1: by + htot };
        let tr = if st.rot != 0.0 { format!(" transform=\"rotate({} {} {})\"", n(-st.rot), n(x), n(y)) } else { String::new() };
        if let Some((c, a, pad)) = &st.bg {
            let p = pad * self.pt;
            let _ = writeln!(self.out, "<rect x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\" fill=\"{}\" fill-opacity=\"{}\"{}/>", n(bb.x0 - p), n(bb.y0 - p), n(wmax + 2.0 * p), n(htot + 2.0 * p), c, n(*a), tr);
        }
        let weight = if st.bold { " font-weight=\"bold\"" } else { "" };
        for (i, l) in lines.iter().enumerate() {
            let lx = match st.ha { HA::Left => bx, HA::Center => bx + (wmax - widths[i]) / 2.0, HA::Right => bx + wmax - widths[i] };
            let ly = by + asc + lh * i as f64;
            let _ = writeln!(self.out, "<text x=\"{}\" y=\"{}\" font-family=\"NanumGothic\" font-size=\"{}\"{} fill=\"{}\"{} xml:space=\"preserve\">{}</text>", n(lx), n(ly), n(size), weight, st.color, tr, esc(l));
        }
        bb
    }
    /// 화살표. head: 0 없음, 1 끝(to)에만, 2 양쪽. 머리는 열린 꼴(->).
    pub fn arrow(&mut self, from: (f64, f64), to: (f64, f64), color: &str, lw: f64, head: u8) {
        self.line(&[from, to], color, lw, None);
        let (dx, dy) = (to.0 - from.0, to.1 - from.1);
        let len = (dx * dx + dy * dy).sqrt();
        if len < 1e-9 { return; }
        let (ux, uy) = (dx / len, dy / len);
        let hl = 4.0 * self.pt; // 머리 길이
        let hw = 1.6 * self.pt; // 머리 반폭
        let mut heads = vec![];
        if head >= 1 { heads.push((to, (ux, uy))); }
        if head >= 2 { heads.push((from, (-ux, -uy))); }
        for ((px, py), (ax, ay)) in heads {
            let b = (px - ax * hl, py - ay * hl);
            let l = (b.0 - ay * hw, b.1 + ax * hw);
            let r = (b.0 + ay * hw, b.1 - ax * hw);
            self.line(&[l, (px, py), r], color, lw, None);
        }
    }
    /// 글에서 목표점으로 가는 지시선 (matplotlib annotate 와 같은 꼴: 글 상자 가운데에서 출발, 상자 밖부터 그림)
    pub fn leader(&mut self, bb: BBox, to: (f64, f64), color: &str, lw: f64) {
        let c = bb.center();
        let (dx, dy) = (to.0 - c.0, to.1 - c.1);
        let len = (dx * dx + dy * dy).sqrt();
        if len < 1e-9 { return; }
        let pad = 2.0 * self.pt;
        let (hw, hh) = ((bb.x1 - bb.x0) / 2.0 + pad, (bb.y1 - bb.y0) / 2.0 + pad);
        // 상자 경계까지의 비율
        let tx = if dx.abs() > 1e-12 { hw / dx.abs() } else { f64::INFINITY };
        let ty = if dy.abs() > 1e-12 { hh / dy.abs() } else { f64::INFINITY };
        let t0 = tx.min(ty).min(1.0);
        let t1 = 1.0 - (pad / len).min(1.0 - t0);
        if t1 <= t0 { return; }
        self.arrow((c.0 + dx * t0, c.1 + dy * t0), (c.0 + dx * t1, c.1 + dy * t1), color, lw, 1);
    }

    pub fn svg(&self) -> String {
        let (wu, hu) = if self.mm { (format!("{}mm", n(self.w)), format!("{}mm", n(self.h))) } else { (n(self.w), n(self.h)) };
        format!("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"{}\" height=\"{}\" viewBox=\"0 0 {} {}\">\n<rect x=\"0\" y=\"0\" width=\"{}\" height=\"{}\" fill=\"#ffffff\"/>\n{}</svg>\n", wu, hu, n(self.w), n(self.h), n(self.w), n(self.h), self.out)
    }
    fn tree(&self) -> Result<usvg::Tree, String> {
        let mut opt = usvg::Options::default();
        let db = Arc::make_mut(&mut opt.fontdb);
        db.load_font_data(FONT_REG.to_vec());
        db.load_font_data(FONT_BOLD.to_vec());
        opt.font_family = "NanumGothic".into();
        usvg::Tree::from_str(&self.svg(), &opt).map_err(|e| format!("SVG 풀이: {e}"))
    }
    /// PNG 로 저장. dpi: mm 캔버스는 인치당 점 수, 픽셀 캔버스는 무시(1:1).
    pub fn save_png(&self, path: &str, dpi: f64) -> Result<(u32, u32), String> {
        let tree = self.tree()?;
        let (wpx, hpx) = if self.mm { ((self.w / 25.4 * dpi).round(), (self.h / 25.4 * dpi).round()) } else { (self.w.round(), self.h.round()) };
        let sz = tree.size();
        let mut pm = tiny_skia::Pixmap::new(wpx as u32, hpx as u32).ok_or("그림 크기")?;
        pm.fill(tiny_skia::Color::WHITE);
        let ts = tiny_skia::Transform::from_scale(wpx as f32 / sz.width(), hpx as f32 / sz.height());
        resvg::render(&tree, ts, &mut pm.as_mut());
        pm.save_png(path).map_err(|e| format!("{path}: {e}"))?;
        Ok((wpx as u32, hpx as u32))
    }
    /// PDF 로 저장 (벡터, 글꼴 포함).
    pub fn save_pdf(&self, path: &str) -> Result<(), String> {
        let tree = self.tree()?;
        let mut po = svg2pdf::PageOptions::default();
        po.dpi = 96.0; // usvg 는 mm 를 96 dpi 픽셀로 바꾼다 → 쪽 크기가 실제 mm 와 같아진다
        let pdf = svg2pdf::to_pdf(&tree, svg2pdf::ConversionOptions::default(), po).map_err(|e| format!("PDF 변환: {e:?}"))?;
        std::fs::write(path, pdf).map_err(|e| format!("{path}: {e}"))
    }
    #[allow(dead_code)]
    pub fn save_svg(&self, path: &str) -> Result<(), String> {
        std::fs::write(path, self.svg()).map_err(|e| format!("{path}: {e}"))
    }
}

/// 자료 좌표(x 오른쪽, y 위) → 캔버스 좌표
#[derive(Clone, Copy)]
pub struct Axes { pub ox: f64, pub oy: f64, pub s: f64 }
impl Axes {
    /// 자료 범위 (x0..x1, y0..y1)의 왼쪽 아래가 캔버스 (left, bottom)에 오도록, 배율 s (캔버스 단위 / 자료 단위)
    pub fn new(left: f64, bottom: f64, x0: f64, y0: f64, s: f64) -> Self { Axes { ox: left - x0 * s, oy: bottom + y0 * s, s } }
    pub fn p(&self, x: f64, y: f64) -> (f64, f64) { (self.ox + x * self.s, self.oy - y * self.s) }
}
