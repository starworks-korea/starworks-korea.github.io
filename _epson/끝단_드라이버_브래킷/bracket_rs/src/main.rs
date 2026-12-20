//! 로봇 끝단 드라이버 브래킷 (EPSON T6-B602S) 도구.
//!   bracket sketch <그림.png>     확인용 약도
//!   bracket build <폴더>          STEP·STL·BOM·검사·렌더 시트
//!   bracket model <폴더>          렌더 시트 없이 STEP·STL·BOM·검사만
//!   bracket probe                 부품별 면·모서리 수, 부피, 닫힘 확인
mod brep;
mod build;
mod draw;
mod model;
mod raster;
mod sheet;
mod sketch;
mod step;

use brep::Tol;

fn probe() -> Result<(), String> {
    let fine = Tol { chord: 0.01, ang: 0.05 };
    for p in model::parts()?.iter().chain(model::refs()?.iter()) {
        let (f, e, v, l) = p.shape.check()?;
        let m = p.shape.mesh(fine)?;
        let (lo, hi) = m.bbox();
        println!("{:30} F{f} E{e} V{v} L{l}  V-E+F-(L-F)={}  부피 {:.4}  닫힘 {}  {:.3}x{:.3}x{:.3}  삼각형 {}", p.no, v as i64 - e as i64 + f as i64 - (l as i64 - f as i64), m.volume(), m.closed(), hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], m.tris.len());
    }
    Ok(())
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let r = match a.iter().map(|s| s.as_str()).collect::<Vec<_>>().as_slice() {
        ["sketch", out] => sketch::run(out),
        ["probe"] => probe(),
        ["build", out] => build::run(out, true),
        ["model", out] => build::run(out, false),
        _ => Err("쓰는 법: bracket build <폴더> | bracket model <폴더> | bracket sketch <그림.png> | bracket probe".into()),
    };
    if let Err(e) = r {
        eprintln!("{e}");
        std::process::exit(1);
    }
}
