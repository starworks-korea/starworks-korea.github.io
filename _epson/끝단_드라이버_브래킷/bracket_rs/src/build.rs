//! STEP·STL 저장, 다시 읽어 확인, 간섭 검사, 질량·BOM, 렌더 시트. build.py + render.py 의 흐름을 옮긴 것.
use crate::brep::{Mesh, Solid, Tol};
use crate::model::{self, Mat, Part};
use crate::raster::{PartMesh, V3};
use crate::sheet::{BomRow, SheetInput};
use crate::step::{self, StepPart};
use std::collections::HashMap;
use std::fmt::Write as _;

/// 지금 시각 (UTC, STEP 머리말용)
fn now_iso() -> String {
    let s = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) as i64;
    let (days, rem) = (s.div_euclid(86400), s.rem_euclid(86400));
    let z = days + 719468;
    let era = z.div_euclid(146097);
    let doe = z.rem_euclid(146097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}", y, m, d, rem / 3600, rem % 3600 / 60, rem % 60)
}

/// 두 닫힌 망이 겹치는 부피 (mm³). 겹친 상자 안에 z 방향 기둥을 촘촘히 세워, 기둥마다 두 솔리드 안쪽 구간이 겹치는 길이를 더한다.
/// z 방향은 정확하고 xy 는 칸 크기(기본 0.05 mm)만큼 어림이다. 면끼리 맞닿기만 한 것은 0 이 된다.
pub fn overlap_volume(a: &Mesh, b: &Mesh, cell: f64) -> f64 {
    let ((al, ah), (bl, bh)) = (a.bbox(), b.bbox());
    let lo = [al[0].max(bl[0]), al[1].max(bl[1]), al[2].max(bl[2])];
    let hi = [ah[0].min(bh[0]), ah[1].min(bh[1]), ah[2].min(bh[2])];
    if (0..3).any(|k| hi[k] - lo[k] < 1e-9) { return 0.0; }
    let nx = (((hi[0] - lo[0]) / cell).ceil() as usize).clamp(1, 800);
    let ny = (((hi[1] - lo[1]) / cell).ceil() as usize).clamp(1, 800);
    let (dx, dy) = ((hi[0] - lo[0]) / nx as f64, (hi[1] - lo[1]) / ny as f64);
    // 기둥 자리는 칸 가운데에서 조금 비켜 삼각형 변과 겹치지 않게 한다
    let (jx, jy) = (0.5 + 1.3e-4, 0.5 + 2.9e-4);
    let hits = |m: &Mesh| -> Vec<Vec<f64>> {
        let mut cols: Vec<Vec<f64>> = vec![vec![]; nx * ny];
        for t in &m.tris {
            let p: [V3; 3] = [m.pos[t[0] as usize], m.pos[t[1] as usize], m.pos[t[2] as usize]];
            let gx: Vec<f64> = p.iter().map(|q| (q[0] - lo[0]) / dx).collect();
            let gy: Vec<f64> = p.iter().map(|q| (q[1] - lo[1]) / dy).collect();
            let den = (gy[1] - gy[2]) * (gx[0] - gx[2]) + (gx[2] - gx[1]) * (gy[0] - gy[2]);
            if den.abs() < 1e-12 { continue; }
            let x0 = (gx[0].min(gx[1]).min(gx[2]) - 1.0).floor().max(0.0) as usize;
            let x1 = (gx[0].max(gx[1]).max(gx[2]).ceil().max(0.0) as usize).min(nx - 1);
            let y0 = (gy[0].min(gy[1]).min(gy[2]) - 1.0).floor().max(0.0) as usize;
            let y1 = (gy[0].max(gy[1]).max(gy[2]).ceil().max(0.0) as usize).min(ny - 1);
            if gx[0].max(gx[1]).max(gx[2]) < 0.0 || gy[0].max(gy[1]).max(gy[2]) < 0.0 { continue; }
            for yy in y0..=y1 {
                let cy = yy as f64 + jy;
                for xx in x0..=x1 {
                    let cx = xx as f64 + jx;
                    let w0 = ((gy[1] - gy[2]) * (cx - gx[2]) + (gx[2] - gx[1]) * (cy - gy[2])) / den;
                    let w1 = ((gy[2] - gy[0]) * (cx - gx[2]) + (gx[0] - gx[2]) * (cy - gy[2])) / den;
                    let w2 = 1.0 - w0 - w1;
                    if w0 < 0.0 || w1 < 0.0 || w2 < 0.0 { continue; }
                    cols[yy * nx + xx].push(w0 * p[0][2] + w1 * p[1][2] + w2 * p[2][2]);
                }
            }
        }
        for c in cols.iter_mut() { c.sort_by(|x, y| x.partial_cmp(y).unwrap()); }
        cols
    };
    let (ca, cb) = (hits(a), hits(b));
    let mut len = 0.0;
    for i in 0..nx * ny {
        let (za, zb) = (&ca[i], &cb[i]);
        for ia in (0..za.len() / 2).map(|k| (za[2 * k], za[2 * k + 1])) {
            for ib in (0..zb.len() / 2).map(|k| (zb[2 * k], zb[2 * k + 1])) {
                let l = ia.1.min(ib.1) - ia.0.max(ib.0);
                if l > 0.0 { len += l; }
            }
        }
    }
    len * dx * dy
}

fn boxes_touch(a: &(V3, V3), b: &(V3, V3)) -> bool {
    (0..3).all(|k| !(a.1[k] < b.0[k] || b.1[k] < a.0[k]))
}

fn json_str(s: &str) -> String { format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\"")) }

pub fn run(out: &str, with_sheet: bool) -> Result<(), String> {
    std::fs::create_dir_all(out).map_err(|e| format!("{out}: {e}"))?;
    let t0 = std::time::Instant::now();
    let parts = model::parts()?;
    let refs = model::refs()?;
    for p in parts.iter().chain(refs.iter()) {
        p.shape.check().map_err(|e| format!("{}: {e}", p.no))?;
    }
    let stamp = now_iso();
    // ---- STEP ----
    let main = format!("{out}/{}.stp", model::PRD);
    let sp: Vec<StepPart> = parts.iter().map(|p| StepPart { name: p.no, solid: &p.shape, rgb: model::rgb(p.col), locs: &p.locs, parent: p.parent }).collect();
    step::write(&main, model::PRD, &[model::S1, model::S2N], &sp, &stamp)?;
    for r in &refs {
        step::write(&format!("{out}/{}.stp", r.no), r.no, &[], &[StepPart { name: r.no, solid: &r.shape, rgb: model::rgb(r.col), locs: &r.locs, parent: None }], &stamp)?;
    }
    // ---- 출력용 STL (부품 자기 좌표, 바닥 Z=0) ----
    let stl_tol = Tol { chord: 0.01, ang: 0.025 }; // 기존 출력용 STL 과 같은 촘촘함 (원 하나를 252 조각)
    for p in parts.iter().filter(|p| p.prc == "3DP-FDM") {
        let m = p.shape.mesh(stl_tol)?;
        if !m.closed() { return Err(format!("{}: STL 망이 닫히지 않음", p.no)); }
        let n = m.save_stl(&format!("{out}/{}.stl", p.no), p.no)?;
        println!("STL {} 삼각형 {}", p.no, n);
    }
    // ---- STEP 다시 읽어 확인 ----
    let rb = step::read_back(&main)?;
    let mut bad: Vec<&str> = rb.nodes.iter().map(|n| n.1.as_str()).filter(|n| !step::name_ok(n)).collect();
    bad.sort();
    bad.dedup();
    println!("STEP 재읽기: 노드 {} 솔리드 {} 이름 위반 {:?} mm 단위 {}", rb.nodes.len(), rb.solids, bad, rb.mm);
    println!("스키마: {}", rb.schema.chars().take(60).collect::<String>());
    let mut tree: Vec<((usize, String), usize)> = vec![];
    for n in &rb.nodes {
        match tree.iter_mut().find(|t| t.0 == *n) { Some(t) => t.1 += 1, None => tree.push((n.clone(), 1)) }
    }
    for ((d, n), c) in &tree { println!("{}{} {}", "  ".repeat(*d), n, if *c > 1 { format!("x{c}") } else { String::new() }); }
    if !bad.is_empty() || !rb.mm { return Err("STEP 확인 실패".into()); }

    // ---- 간섭 검사 ----
    let fine = Tol { chord: 1e-4, ang: 0.01 }; // 부피·질량 계산용 (원 하나를 700 조각 남짓)
    let chk_tol = Tol { chord: 0.01, ang: 0.05 };
    struct Item<'a> { part: &'a Part, li: usize, mesh: Mesh, bb: (V3, V3) }
    let mut items: Vec<Item> = vec![];
    for p in parts.iter().chain(refs.iter()) {
        let m = p.shape.mesh(chk_tol)?;
        for (li, loc) in p.locs.iter().enumerate() {
            let mm = m.transformed(loc);
            let bb = mm.bbox();
            items.push(Item { part: p, li, mesh: mm, bb });
        }
    }
    let mut hits: Vec<(String, usize, String, usize, f64)> = vec![];
    let mut npair = 0;
    for i in 0..items.len() {
        for j in i + 1..items.len() {
            if !boxes_touch(&items[i].bb, &items[j].bb) { continue; }
            npair += 1;
            let v = overlap_volume(&items[i].mesh, &items[j].mesh, 0.05);
            if v.abs() > 1e-3 { hits.push((items[i].part.no.into(), items[i].li, items[j].part.no.into(), items[j].li, (v * 1000.0).round() / 1000.0)); }
        }
    }
    // 검사가 겹침을 잡아내는지 일부러 겹친 상자로 확인
    let mut bx = Solid::default();
    model::prism(&mut bx, [-5.0, -5.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0], 10.0, &vec![((0.0, 0.0), model::S2::Line), ((10.0, 0.0), model::S2::Line), ((10.0, 10.0), model::S2::Line), ((0.0, 10.0), model::S2::Line)], &[])?;
    let chk = overlap_volume(&refs[0].shape.mesh(fine)?, &bx.mesh(fine)?, 0.0125);
    println!("검사 자체 확인(일부러 겹친 상자) 교차 부피 {:.1}", chk);
    println!("간섭 검사: 겹침 후보 {} 쌍, 간섭 {} 건", npair, hits.len());
    for h in &hits { println!("   {:?}", h); }

    // ---- 질량·BOM ----
    let mut bom: Vec<BomRow> = vec![];
    let mut tot = 0.0;
    for (k, p) in parts.iter().enumerate() {
        let m = p.shape.mesh(fine)?;
        let vol = m.volume();
        let mass = vol * p.rho * 1e-6;
        let q = p.locs.len();
        tot += mass * q as f64;
        let (lo, hi) = m.bbox();
        let size = format!("{:.1}x{:.1}x{:.1}", hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
        println!("{:2} {:32} x{}  {:7.1} g/개  {}  (부피 {:.3} mm³)", k + 1, p.no, q, mass, size, vol);
        bom.push(BomRow { n: k + 1, no: p.no.into(), kr: p.kr.into(), mat: p.mat.into(), prc: p.prc.into(), kind: p.kind.into(), col: p.col.into(), qty: q, mass_g: (mass * 10.0).round() / 10.0, size });
    }
    println!("조립 질량(상대품 제외, 속 채움 100 % 기준) {:.0} g", tot);
    let mut lo = [f64::INFINITY; 3];
    let mut hi = [f64::NEG_INFINITY; 3];
    for it in items.iter().filter(|it| it.part.kind != "REF") {
        for k in 0..3 { lo[k] = lo[k].min(it.bb.0[k]); hi[k] = hi[k].max(it.bb.1[k]); }
    }
    println!("외형(상대품 제외) X {:.1}~{:.1}  Y {:.1}~{:.1}  Z {:.1}~{:.1} → {:.1} x {:.1} x {:.1}", lo[0], hi[0], lo[1], hi[1], lo[2], hi[2], hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    let mut j = String::from("{\n \"bom\": [\n");
    for (i, b) in bom.iter().enumerate() {
        let _ = writeln!(j, "  {{\"n\": {}, \"no\": {}, \"kr\": {}, \"mat\": {}, \"prc\": {}, \"kind\": {}, \"col\": {}, \"qty\": {}, \"mass_g\": {:.1}, \"size\": {}}}{}", b.n, json_str(&b.no), json_str(&b.kr), json_str(&b.mat), json_str(&b.prc), json_str(&b.kind), json_str(&b.col), b.qty, b.mass_g, json_str(&b.size), if i + 1 < bom.len() { "," } else { "" });
    }
    let hj: Vec<String> = hits.iter().map(|h| format!("[{}, {}, {}, {}, {}]", json_str(&h.0), h.1, json_str(&h.2), h.3, h.4)).collect();
    let _ = write!(j, " ],\n \"total_g\": {:.0},\n \"interf\": [{}],\n \"solids\": {}\n}}\n", tot, hj.join(", "), rb.solids);
    std::fs::write(format!("{out}/bom.json"), j).map_err(|e| e.to_string())?;
    println!("모델·검사 시간 {:.2} s", t0.elapsed().as_secs_f64());

    // ---- 렌더 시트 ----
    if with_sheet {
        let view_tol = Tol { chord: 0.04, ang: 0.15 };
        let mut ids: HashMap<&str, i32> = HashMap::new();
        let mut meshes: Vec<PartMesh> = vec![];
        for p in parts.iter().chain(refs.iter()) {
            let m = p.shape.mesh(view_tol)?;
            let n = ids.len() as i32;
            let id = *ids.entry(p.no).or_insert(n);
            for loc in &p.locs {
                let mm = m.transformed(loc);
                meshes.push(PartMesh { id, color: model::rgb(p.col), pos: mm.pos, tris: mm.tris });
            }
        }
        crate::sheet::run(&SheetInput { prd: model::PRD, l: model::L, meshes: &meshes, bom: &bom, total_g: tot.round(), interf: hits.len() }, out)?;
    }
    println!("전체 시간 {:.2} s", t0.elapsed().as_secs_f64());
    let _ = Mat::ID;
    Ok(())
}
