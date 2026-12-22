//! 사진 처리: MJPEG 다듬기, 회전, 밝기 검사, 좌표 눈금과 설명 줄 그리기
use crate::calib::Homography;
use ab_glyph::{Font, FontRef, PxScale, ScaleFont};
use image::{codecs::jpeg::JpegEncoder, Rgb, RgbImage};
use std::sync::OnceLock;

pub const BAR: u32 = 64;

fn font() -> &'static FontRef<'static> {
    static F: OnceLock<FontRef<'static>> = OnceLock::new();
    F.get_or_init(|| FontRef::try_from_slice(include_bytes!("../fonts/NanumGothic-Bold.ttf")).expect("글꼴"))
}

pub fn encode(img: &RgbImage, q: u8) -> Vec<u8> {
    let mut v = vec![];
    JpegEncoder::new_with_quality(&mut v, q).encode_image(img).expect("JPEG 쓰기");
    v
}

/// SOS 앞까지의 표식을 (표식, 시작, 끝) 으로 훑는다.
fn segments(b: &[u8]) -> Option<Vec<(u8, usize, usize)>> {
    if b.len() < 4 || b[0] != 0xff || b[1] != 0xd8 {
        return None;
    }
    let (mut i, mut v) = (2, vec![]);
    while i + 4 <= b.len() {
        if b[i] != 0xff {
            return None;
        }
        if b[i + 1] == 0xff {
            i += 1;
            continue;
        }
        let end = i + 2 + u16::from_be_bytes([b[i + 2], b[i + 3]]) as usize;
        if end > b.len() {
            return None;
        }
        v.push((b[i + 1], i, end));
        if b[i + 1] == 0xda {
            return Some(v);
        }
        i = end;
    }
    None
}

/// 끝까지 온전한 JPEG 만 돌려준다. USB 카메라의 MJPEG 는 허프만 표가 빠진 것이 많아 표준 표를 채운다.
pub fn whole_jpeg(b: &[u8]) -> Option<Vec<u8>> {
    let end = b.iter().rposition(|&x| x != 0)? + 1;
    let b = &b[..end];
    if !b.ends_with(&[0xff, 0xd9]) {
        return None;
    }
    let seg = segments(b)?;
    if seg.iter().any(|s| s.0 == 0xc4) {
        return Some(b.to_vec());
    }
    static DHT: OnceLock<Vec<u8>> = OnceLock::new();
    let dht = DHT.get_or_init(|| {
        // 이 라이브러리의 JPEG 쓰기는 표준 허프만 표를 쓰므로 거기서 그대로 가져온다.
        let j = encode(&RgbImage::new(16, 16), 80);
        segments(&j).expect("표준 표").iter().filter(|s| s.0 == 0xc4).flat_map(|s| j[s.1..s.2].to_vec()).collect()
    });
    let sos = seg.last()?.1;
    Some([&b[..sos], dht, &b[sos..]].concat())
}

pub fn decode(jpeg: &[u8]) -> Result<RgbImage, String> {
    image::load_from_memory_with_format(jpeg, image::ImageFormat::Jpeg).map(|i| i.to_rgb8()).map_err(|e| format!("사진을 풀지 못했습니다: {e}"))
}

pub fn rotate(img: RgbImage, deg: u32) -> RgbImage {
    match deg {
        90 => image::imageops::rotate90(&img),
        180 => image::imageops::rotate180(&img),
        270 => image::imageops::rotate270(&img),
        _ => img,
    }
}

pub fn fit(img: RgbImage, w: u32) -> RgbImage {
    if w == 0 || w >= img.width() {
        return img;
    }
    let h = (img.height() as u64 * w as u64 / img.width() as u64).max(1) as u32;
    image::imageops::resize(&img, w, h, image::imageops::FilterType::Triangle)
}

/// 평균 밝기 0~255
pub fn brightness(img: &RgbImage) -> f32 {
    let (mut s, mut n) = (0u64, 0u64);
    for p in img.pixels().step_by(7) {
        s += (p[0] as u64 * 3 + p[1] as u64 * 6 + p[2] as u64) / 10;
        n += 1;
    }
    s as f32 / n.max(1) as f32
}

fn blend(img: &mut RgbImage, x: i32, y: i32, c: [u8; 3], a: f32) {
    if x < 0 || y < 0 || x >= img.width() as i32 || y >= img.height() as i32 {
        return;
    }
    let p = img.get_pixel_mut(x as u32, y as u32);
    for k in 0..3 {
        p[k] = (p[k] as f32 * (1.0 - a) + c[k] as f32 * a) as u8;
    }
}

pub fn line(img: &mut RgbImage, a: (f64, f64), b: (f64, f64), w: i32, c: [u8; 3], al: f32) {
    let big = 20_000.0;
    if ![a.0, a.1, b.0, b.1].iter().all(|v| v.is_finite() && v.abs() < big) {
        return;
    }
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let n = dx.abs().max(dy.abs()).ceil().max(1.0);
    let steep = dy.abs() > dx.abs();
    for i in 0..=n as i32 {
        let t = i as f64 / n;
        let (x, y) = ((a.0 + dx * t).round() as i32, (a.1 + dy * t).round() as i32);
        for o in 0..w {
            let o = o - w / 2;
            if steep { blend(img, x + o, y, c, al) } else { blend(img, x, y + o, c, al) }
        }
    }
}

pub fn text(img: &mut RgbImage, x: f32, y: f32, px: f32, c: [u8; 3], s: &str) -> f32 {
    let f = font().as_scaled(PxScale::from(px));
    let (mut cx, base) = (x, y + f.ascent());
    let mut prev = None;
    for ch in s.chars() {
        let id = f.glyph_id(ch);
        if let Some(p) = prev {
            cx += f.kern(p, id);
        }
        if let Some(o) = f.outline_glyph(id.with_scale_and_position(px, ab_glyph::point(cx, base))) {
            let r = o.px_bounds();
            o.draw(|gx, gy, a| blend(img, r.min.x as i32 + gx as i32, r.min.y as i32 + gy as i32, c, a.min(1.0)));
        }
        cx += f.h_advance(id);
        prev = Some(id);
    }
    cx
}

fn label(img: &mut RgbImage, x: f32, y: f32, px: f32, c: [u8; 3], s: &str) {
    for (dx, dy) in [(-2.0, 0.0), (2.0, 0.0), (0.0, -2.0), (0.0, 2.0)] {
        text(img, x + dx, y + dy, px, [0, 0, 0], s);
    }
    text(img, x, y, px, c, s);
}

/// 100 mm 눈금. 맞춘 점들이 둘러싼 범위 밖은 믿을 수 없으므로 그 범위 안에만 그린다.
pub fn grid(img: &mut RgbImage, h: &Homography) {
    let (x0, x1, y0, y1) = h.range;
    let col = [255, 210, 60];
    let first = |v: f64| (v / 100.0).ceil() as i32;
    let last = |v: f64| (v / 100.0).floor() as i32;
    for i in first(x0)..=last(x1) {
        let x = i as f64 * 100.0;
        line(img, h.to_px(x, y0), h.to_px(x, y1), 1, col, 0.55);
        let p = h.to_px(x, y0);
        label(img, p.0 as f32 - 20.0, p.1 as f32 + 4.0, 20.0, col, &format!("X{x:.0}"));
    }
    for i in first(y0)..=last(y1) {
        let y = i as f64 * 100.0;
        line(img, h.to_px(x0, y), h.to_px(x1, y), 1, col, 0.55);
        let p = h.to_px(x0, y);
        label(img, p.0 as f32 - 62.0, p.1 as f32 - 12.0, 20.0, col, &format!("Y{y:.0}"));
    }
}

pub fn cross(img: &mut RgbImage, p: (f64, f64), s: &str) {
    let c = [255, 40, 40];
    line(img, (p.0 - 34.0, p.1), (p.0 + 34.0, p.1), 3, c, 1.0);
    line(img, (p.0, p.1 - 34.0), (p.0, p.1 + 34.0), 3, c, 1.0);
    label(img, p.0 as f32 + 14.0, p.1 as f32 + 10.0, 24.0, c, s);
}

/// 사진 아래에 설명 줄을 붙인다. 사진 자체는 가리지 않는다.
pub fn with_bar(img: &RgbImage, left: &str, warn: &str) -> RgbImage {
    let (w, h) = img.dimensions();
    let mut out = RgbImage::from_pixel(w, h + BAR, Rgb([20, 24, 30]));
    image::imageops::replace(&mut out, img, 0, 0);
    let x = text(&mut out, 16.0, h as f32 + 16.0, 30.0, [235, 238, 242], left);
    if !warn.is_empty() {
        text(&mut out, x + 28.0, h as f32 + 16.0, 30.0, [255, 120, 90], warn);
    }
    out
}

/// 여러 장을 왼쪽부터 나란히
pub fn sheet(v: &[RgbImage]) -> RgbImage {
    let w = v.iter().map(|i| i.width() + 12).sum::<u32>().max(13) - 12;
    let mut o = RgbImage::from_pixel(w, v.iter().map(|i| i.height()).max().unwrap_or(1), Rgb([20, 24, 30]));
    let mut x = 0;
    for i in v {
        image::imageops::replace(&mut o, i, x, 0);
        x += i.width() as i64 + 12;
    }
    o
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_huffman_tables_are_filled() {
        let img = RgbImage::from_fn(64, 48, |x, y| Rgb([(x * 4) as u8, (y * 5) as u8, 90]));
        let j = encode(&img, 90);
        let mut cut = j.clone();
        for s in segments(&j).unwrap().iter().rev().filter(|s| s.0 == 0xc4) {
            cut.drain(s.1..s.2);
        }
        assert!(cut.len() < j.len());
        assert_eq!(decode(&whole_jpeg(&cut).unwrap()).unwrap(), decode(&j).unwrap());
    }

    #[test]
    fn broken_frames_are_rejected() {
        let j = encode(&RgbImage::new(64, 48), 90);
        assert!(whole_jpeg(&j[..j.len() - 40]).is_none());
        assert!(whole_jpeg(&[0; 100]).is_none());
        assert!(whole_jpeg(&[]).is_none());
        let padded = [&j[..], &[0u8; 32]].concat();
        assert_eq!(whole_jpeg(&padded).unwrap(), j);
    }
}
