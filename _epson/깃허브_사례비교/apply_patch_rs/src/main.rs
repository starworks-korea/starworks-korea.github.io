//! epson_link 0.4.0 -> 깃허브 공개 사례(엡손 공식 Node-RED 노드)에서 따온 것을 넣는다.
//! 각 자리를 정확히 한 번 찾지 못하면 멈춘다. (apply_patch.py 를 러스트로 옮긴 것, 2026-12-20)
//!
//! 쓰는 법: apply_patch <epson_link 소스 폴더>      (그 안의 src/main.rs, src/ui.html 을 고친다)
//!         apply_patch --check <폴더>             (고치지 않고 자리만 센다)
//!
//! 바꿀 글은 src/reps.rs 의 표(REPS)에 있다. 표의 순서대로 적용한다.

mod reps;
use reps::{Rep, REPS};
use std::{env, fs, process::exit};

/// 파이썬의 글 읽기와 같게 줄 끝(CRLF, CR)을 LF 로 맞춘다.
fn to_lf(s: &str) -> String {
    s.replace("\r\n", "\n").replace('\r', "\n")
}

/// 표의 한 줄을 적용한다. 자리를 기대한 횟수만큼 못 찾으면 이유를 돌려준다.
fn apply(s: &mut String, r: &Rep) -> Result<(), String> {
    let n = s.matches(r.old).count();
    if n != r.count {
        let head: String = r.old.chars().take(70).collect();
        return Err(format!("자리를 {}번 찾음 (기대 {}): {:?}", n, r.count, head));
    }
    *s = s.replace(r.old, r.new);
    Ok(())
}

fn patch_file(path: &str, file: &str, write: bool) -> Result<usize, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("{path}: {e}"))?;
    let mut s = to_lf(&raw);
    let mut done = 0;
    for r in REPS.iter().filter(|r| r.file == file) {
        apply(&mut s, r).map_err(|e| format!("{path}: {e}"))?;
        done += 1;
    }
    if write {
        fs::write(path, s).map_err(|e| format!("{path}: {e}"))?;
    }
    Ok(done)
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let (check, root) = match args.as_slice() {
        [r] if r != "--check" => (false, r.clone()),
        [c, r] if c == "--check" => (true, r.clone()),
        _ => {
            eprintln!("쓰는 법: apply_patch [--check] <epson_link 소스 폴더>");
            exit(2);
        }
    };
    // 둘 다 자리가 맞는지 먼저 본 뒤에 쓴다 (하나만 고쳐진 채 멈추지 않게).
    let files = [("main", format!("{root}/src/main.rs")), ("ui", format!("{root}/src/ui.html"))];
    for (file, path) in &files {
        if let Err(e) = patch_file(path, file, false) {
            eprintln!("{e}");
            exit(1);
        }
    }
    if !check {
        for (file, path) in &files {
            match patch_file(path, file, true) {
                Ok(n) => println!("{path}: {n}곳 고침"),
                Err(e) => {
                    eprintln!("{e}");
                    exit(1);
                }
            }
        }
    }
    println!("OK");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stops_when_place_is_missing_or_repeated() {
        let r = Rep { file: "main", old: "abc", new: "x", count: 1 };
        let mut s = String::from("zzz");
        assert!(apply(&mut s, &r).is_err());
        let mut s = String::from("abc abc");
        assert!(apply(&mut s, &r).is_err());
        let mut s = String::from("1 abc 2");
        assert!(apply(&mut s, &r).is_ok());
        assert_eq!(s, "1 x 2");
    }

    #[test]
    fn line_ends_become_lf() {
        assert_eq!(to_lf("a\r\nb\rc\n"), "a\nb\nc\n");
    }

    #[test]
    fn table_is_complete() {
        assert_eq!(REPS.iter().filter(|r| r.file == "main").count(), 14);
        assert_eq!(REPS.iter().filter(|r| r.file == "ui").count(), 5);
    }
}
