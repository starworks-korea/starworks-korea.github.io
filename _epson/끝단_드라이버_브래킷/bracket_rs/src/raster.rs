//! 삼각형 망을 직교 투영으로 그리는 깊이 버퍼 렌더러. render.py 의 render() 를 옮긴 것.
//! 단면 보기는 파이썬에서는 솔리드를 잘라서 그렸지만, 여기서는 화소마다 자르고(깊이 < 자름 깊이 는 버림)
//! 닫힌 솔리드의 홀짝(패리티)으로 잘린 면을 채운다. 결과 그림은 같다.

pub type V3 = [f64; 3];
pub fn dot(a: V3, b: V3) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
pub fn cross(a: V3, b: V3) -> V3 { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
pub fn sub(a: V3, b: V3) -> V3 { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
pub fn norm(a: V3) -> f64 { dot(a, a).sqrt() }
pub fn unit(a: V3) -> V3 { let n = norm(a); [a[0] / n, a[1] / n, a[2] / n] }

/// 조립 위치에 놓인 솔리드 하나의 망. id 는 품번 번호(같은 품번은 같은 번호, 외곽선 판정에 씀).
pub struct PartMesh {
    pub id: i32,
    pub color: [f64; 3],
    pub pos: Vec<V3>,
    pub tris: Vec<[u32; 3]>,
}

pub struct View {
    pub r: V3,              // 화면 오른쪽
    pub u: V3,              // 화면 위쪽
    pub f: V3,              // 보는 방향 (눈 → 물체)
    pub ext: [f64; 4],      // umin, umax, vmin, vmax (mm)
    pub ppm: f64,           // 화소 / mm
    pub ss: usize,          // 덧샘플 배수
    pub clip: Option<f64>,  // 이 깊이(f 방향 좌표)보다 앞쪽은 잘라낸다
}

pub struct Image { pub w: usize, pub h: usize, pub rgb: Vec<[f32; 3]> }
impl Image {
    pub fn to_png(&self) -> Result<Vec<u8>, String> {
        let mut pm = tiny_skia::Pixmap::new(self.w as u32, self.h as u32).ok_or("그림 크기")?;
        for (px, c) in pm.pixels_mut().iter_mut().zip(self.rgb.iter()) {
            let q = |v: f32| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
            *px = tiny_skia::PremultipliedColorU8::from_rgba(q(c[0]), q(c[1]), q(c[2]), 255).unwrap();
        }
        pm.encode_png().map_err(|e| e.to_string())
    }
}

// 화소 가운데에서 아주 조금 비킨 표본점: 삼각형 변과 정확히 겹치는 일을 없앤다(홀짝 세기가 어긋나지 않게).
const JX: f64 = 0.5 + 1.3e-5;
const JY: f64 = 0.5 + 2.9e-5;

pub fn render(meshes: &[PartMesh], v: &View) -> Image {
    let (r, u, f) = (unit(v.r), unit(v.u), unit(v.f));
    let [umin, umax, vmin, vmax] = v.ext;
    let k = v.ppm * v.ss as f64;
    let w = ((umax - umin) * k).round() as usize;
    let h = ((vmax - vmin) * k).round() as usize;
    let n = w * h;
    let mut zb = vec![f64::INFINITY; n];
    let mut idb = vec![-1i32; n];
    let mut nb = vec![[0f32; 3]; n];
    let mut cb = vec![[1f32; 3]; n];
    let light = unit([-f[0] + 0.45 * u[0] - 0.35 * r[0], -f[1] + 0.45 * u[1] - 0.35 * r[1], -f[2] + 0.45 * u[2] - 0.35 * r[2]]);
    let shade = |col: [f64; 3], nrm: V3| -> [f32; 3] {
        let sh = 0.50 + 0.50 * dot(nrm, light).max(0.0);
        [(col[0] * sh + 0.06).clamp(0.0, 1.0) as f32, (col[1] * sh + 0.06).clamp(0.0, 1.0) as f32, (col[2] * sh + 0.06).clamp(0.0, 1.0) as f32]
    };
    let mut parity = if v.clip.is_some() { vec![0u8; n] } else { Vec::new() };
    for m in meshes {
        let px: Vec<f64> = m.pos.iter().map(|p| (dot(*p, r) - umin) * k).collect();
        let py: Vec<f64> = m.pos.iter().map(|p| (vmax - dot(*p, u)) * k).collect();
        let pz: Vec<f64> = m.pos.iter().map(|p| dot(*p, f)).collect();
        let (mut bx0, mut bx1, mut by0, mut by1) = (usize::MAX, 0usize, usize::MAX, 0usize);
        for t in &m.tris {
            let (a, b, c) = (t[0] as usize, t[1] as usize, t[2] as usize);
            let mut nrm = cross(sub(m.pos[b], m.pos[a]), sub(m.pos[c], m.pos[a]));
            let ln = norm(nrm);
            if ln <= 1e-12 { continue; }
            nrm = [nrm[0] / ln, nrm[1] / ln, nrm[2] / ln];
            if dot(nrm, f) > 0.0 { nrm = [-nrm[0], -nrm[1], -nrm[2]]; }
            let xmin = px[a].min(px[b]).min(px[c]).floor().max(0.0);
            let xmax = px[a].max(px[b]).max(px[c]).ceil().min(w as f64 - 1.0);
            let ymin = py[a].min(py[b]).min(py[c]).floor().max(0.0);
            let ymax = py[a].max(py[b]).max(py[c]).ceil().min(h as f64 - 1.0);
            if xmax < xmin || ymax < ymin { continue; }
            let den = (py[b] - py[c]) * (px[a] - px[c]) + (px[c] - px[b]) * (py[a] - py[c]);
            if den.abs() < 1e-12 { continue; }
            let col = shade(m.color, nrm);
            let nf = [nrm[0] as f32, nrm[1] as f32, nrm[2] as f32];
            let (x0, x1, y0, y1) = (xmin as usize, xmax as usize, ymin as usize, ymax as usize);
            for yy in y0..=y1 {
                let gy = yy as f64 + JY;
                for xx in x0..=x1 {
                    let gx = xx as f64 + JX;
                    let w0 = ((py[b] - py[c]) * (gx - px[c]) + (px[c] - px[b]) * (gy - py[c])) / den;
                    let w1 = ((py[c] - py[a]) * (gx - px[c]) + (px[a] - px[c]) * (gy - py[c])) / den;
                    let w2 = 1.0 - w0 - w1;
                    if w0 < 0.0 || w1 < 0.0 || w2 < 0.0 { continue; }
                    let z = w0 * pz[a] + w1 * pz[b] + w2 * pz[c];
                    let i = yy * w + xx;
                    if let Some(zc) = v.clip {
                        if z < zc { continue; }
                        parity[i] ^= 1;
                        bx0 = bx0.min(xx); bx1 = bx1.max(xx); by0 = by0.min(yy); by1 = by1.max(yy);
                    }
                    if z < zb[i] - 1e-6 {
                        zb[i] = z; idb[i] = m.id; nb[i] = nf; cb[i] = col;
                    }
                }
            }
        }
        // 잘린 면: 남은 조각 수가 홀수인 화소는 자름 면에서 이 솔리드 안쪽이다
        if let Some(zc) = v.clip {
            if bx0 != usize::MAX {
                let nrm = [-f[0], -f[1], -f[2]];
                let col = shade(m.color, nrm);
                for yy in by0..=by1 {
                    for xx in bx0..=bx1 {
                        let i = yy * w + xx;
                        if parity[i] & 1 == 1 && zc < zb[i] - 1e-6 {
                            zb[i] = zc; idb[i] = m.id; nb[i] = [nrm[0] as f32, nrm[1] as f32, nrm[2] as f32]; cb[i] = col;
                        }
                        parity[i] = 0;
                    }
                }
            }
        }
    }
    // 외곽선: 품번이 바뀌는 곳, 깊이가 크게 뛰는 곳, 같은 부품 안에서 면이 꺾이는 곳
    let mut e = vec![false; n];
    let zz = |i: usize| if zb[i].is_finite() { zb[i] } else { 1e6 };
    let mut mark = |i: usize, j: usize| {
        let d_id = idb[i] != idb[j];
        let d_z = (zz(i) - zz(j)).abs() > 1.2;
        let d_n = !d_id && idb[j] >= 0 && (nb[i][0] * nb[j][0] + nb[i][1] * nb[j][1] + nb[i][2] * nb[j][2]) < 0.72;
        if d_id || d_z || d_n { e[i] = true; e[j] = true; }
    };
    for yy in 0..h {
        for xx in 0..w {
            let i = yy * w + xx;
            if yy + 1 < h { mark(i, i + w); }
            if xx + 1 < w { mark(i, i + 1); }
        }
    }
    for i in 0..n { if e[i] { cb[i] = [0.10; 3]; } }
    // 덧샘플 평균
    let ss = v.ss;
    if ss > 1 && w % ss == 0 && h % ss == 0 {
        let (ow, oh) = (w / ss, h / ss);
        let mut out = vec![[0f32; 3]; ow * oh];
        let inv = 1.0 / (ss * ss) as f32;
        for oy in 0..oh {
            for ox in 0..ow {
                let mut acc = [0f32; 3];
                for dy in 0..ss { for dx in 0..ss {
                    let c = cb[(oy * ss + dy) * w + ox * ss + dx];
                    acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
                } }
                out[oy * ow + ox] = [acc[0] * inv, acc[1] * inv, acc[2] * inv];
            }
        }
        Image { w: ow, h: oh, rgb: out }
    } else {
        Image { w, h, rgb: cb }
    }
}
