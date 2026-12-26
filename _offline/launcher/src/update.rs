//! 깃허브 Releases 를 통한 자동 업데이트.
//!
//! 프로그램을 열 때 뒤에서 최신 판의 목록(update.txt)을 보고, 깔린 것 가운데 바뀐 묶음만 받아 둡니다.
//! 설치된 파일은 건드리지 않고 사용자 폴더(update/)에 새 묶음을 두고 먼저 읽으므로 관리자 암호가 필요 없습니다.
//! 받은 것은 다음에 아이콘을 누를 때 쓰입니다. 인터넷이 없으면 조용히 지나갑니다.
//!
//!   update/active.txt        쓰는 묶음: <이름> <빌드 번호> <내용 해시>
//!   update/units/<이름>-<해시>/   묶음 내용 (www 와 같은 경로)
//!   update/status.txt        진행 상태, update/checked.txt 마지막으로 확인한 시각
//!   www/__units/<이름>       설치 파일이 깐 묶음의 <빌드 번호> <내용 해시>

use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

use sha2::{Digest, Sha256};

const MANIFEST: &str = "https://github.com/starworks-korea/starworks-korea.github.io/releases/latest/download/update.txt";
const FILES: &str = "https://github.com/starworks-korea/starworks-korea.github.io/releases/download/";
const LOCK_PORT: u16 = 47631;                 // 업데이트가 한 번에 하나만 돌도록 (프로세스가 끝나면 저절로 풀림)
const CHECK_EVERY: u64 = 3 * 3600;
const OS: &str = if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "mac" } else { "linux" };
const EXE: &str = if cfg!(windows) { "starworks.exe" } else { "starworks" };

/// 이 실행 파일의 빌드 번호. 큰 쪽이 새것.
pub fn build() -> u64 { option_env!("OFFLINE_BUILD").and_then(|b| b.parse().ok()).unwrap_or(0) }

#[derive(Clone, Debug, PartialEq)]
pub struct Unit { pub name: String, pub build: u64, pub hash: String }

impl Unit {
    fn parse(line: &str) -> Option<Unit> {
        let mut w = line.split_whitespace();
        let u = Unit { name: w.next()?.into(), build: w.next()?.parse().ok()?, hash: w.next()?.into() };
        (safe(&u.name) && safe(&u.hash)).then_some(u)
    }
    fn dir(&self, home: &Path) -> PathBuf { home.join("units").join(format!("{}-{}", self.name, self.hash)) }
}

fn safe(s: &str) -> bool { !s.is_empty() && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') }

/// 새 묶음을 두는 폴더. apt 로 깐 것(/opt)은 apt 가 업데이트하므로 None.
pub fn home(root: &Path) -> Option<PathBuf> {
    if root.starts_with("/opt/") { return None; }
    if cfg!(target_os = "macos") {
        return Some(PathBuf::from(std::env::var_os("HOME")?).join("Library/Application Support/StarWorksOffline/update"));
    }
    Some(root.parent()?.join("update"))
}

fn installed(root: &Path, name: &str) -> Option<Unit> {
    Unit::parse(&format!("{name} {}", fs::read_to_string(root.join("__units").join(name)).ok()?))
}

fn listed(home: &Path) -> Vec<Unit> {
    fs::read_to_string(home.join("active.txt")).unwrap_or_default().lines().filter_map(Unit::parse).collect()
}

/// 지금 써야 할 새 묶음. 나중에 더 새 설치 파일을 깐 것은 뺍니다.
pub fn active(root: &Path) -> Vec<Unit> {
    let Some(home) = home(root) else { return vec![] };
    listed(&home).into_iter().filter(|u| u.dir(&home).is_dir() && match u.name.as_str() {
        "launcher" => u.build > build(),
        name => installed(root, name).is_some_and(|b| b.build <= u.build),
    }).collect()
}

/// 화면 파일을 찾을 폴더들: 새 묶음 먼저, 설치된 www 는 마지막. 두 번째 값은 브라우저 저장분을 가르는 표시.
pub fn roots(root: &Path, units: &[Unit]) -> Vec<(PathBuf, String)> {
    let home = home(root).unwrap_or_default();
    let mut v: Vec<_> = units.iter().filter(|u| u.name != "launcher").map(|u| (u.dir(&home), u.hash.clone())).collect();
    v.push((root.to_path_buf(), crate::VERSION.into()));
    v
}

/// 켜져 있는 서버가 지금 판과 같은지 가리는 이름.
pub fn state(units: &[Unit]) -> String {
    let list: String = units.iter().filter(|u| u.name != "launcher").map(|u| format!("{} {}\n", u.name, u.hash)).collect();
    if list.is_empty() { crate::VERSION.into() } else { format!("{}+{}", crate::VERSION, &hex(&Sha256::digest(list))[..12]) }
}

/// 받아 둔 더 새 실행 파일.
pub fn newer_launcher(root: &Path) -> Option<PathBuf> {
    let u = active(root).into_iter().find(|u| u.name == "launcher")?;
    let exe = u.dir(&home(root)?).join(EXE);
    exe.is_file().then_some(exe)
}

/// 첫 화면에 보여 줄 상태 (JSON).
pub fn status(root: &Path, serving: &str) -> String {
    let Some(home) = home(root) else { return r#"{"auto":false}"#.into() };
    let text = fs::read_to_string(home.join("status.txt")).unwrap_or_default();
    let (word, version) = text.trim().split_once(' ').unwrap_or((text.trim(), ""));
    let word = if state(&active(root)) != serving { "ready" } else if matches!(word, "latest" | "downloading" | "failed") { word } else { "unknown" };
    let version: String = version.chars().filter(|c| c.is_ascii_digit() || *c == '.').collect();
    format!(r#"{{"auto":true,"state":"{word}","version":"{version}"}}"#)
}

/// 쓰지 않는 옛 묶음을 지움. 업데이트가 도는 중이면 건드리지 않음.
pub fn tidy(root: &Path) {
    let Some(home) = home(root) else { return };
    let Some(_lock) = lock() else { return };
    let keep: HashSet<PathBuf> = listed(&home).iter().map(|u| u.dir(&home)).collect();
    for e in fs::read_dir(home.join("units")).into_iter().flatten().flatten() {
        if !keep.contains(&e.path()) { let _ = fs::remove_dir_all(e.path()); }
    }
}

fn lock() -> Option<TcpListener> { TcpListener::bind((Ipv4Addr::LOCALHOST, LOCK_PORT)).ok() }

fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs()) }

/// 마지막 확인에서 시간이 지났으면 true.
pub fn due(root: &Path) -> bool {
    let Some(home) = home(root) else { return false };
    let last = fs::read_to_string(home.join("checked.txt")).ok().and_then(|s| s.trim().parse::<u64>().ok()).unwrap_or(0);
    now().abs_diff(last) >= CHECK_EVERY
}

#[derive(Debug)]
struct Offer { unit: Unit, sha: String, size: u64, file: String }

#[derive(Debug)]
struct Manifest { build: u64, version: String, tag: String, offers: Vec<Offer> }

fn parse(text: &str) -> Option<Manifest> {
    let mut lines = text.lines();
    if lines.next()?.trim() != "starworks-update 1" { return None; }
    let mut m = Manifest { build: 0, version: String::new(), tag: String::new(), offers: vec![] };
    for line in lines {
        let w: Vec<&str> = line.split_whitespace().collect();
        match w[..] {
            ["build", b] => m.build = b.parse().ok()?,
            ["version", v] => m.version = v.into(),
            ["tag", t] if t.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.') => m.tag = t.into(),
            [kind @ ("unit" | "launcher"), name, hash, sha, size, file] => {
                if kind == "launcher" && name != OS { continue; }
                let name = if kind == "launcher" { "launcher" } else { name };
                let unit = Unit { name: name.into(), build: m.build, hash: hash.into() };
                if !safe(name) || !safe(hash) || !file.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.') { return None; }
                m.offers.push(Offer { unit, sha: sha.into(), size: size.parse().ok()?, file: file.into() });
            }
            _ => {}   // 나중 판이 더한 줄은 넘어감
        }
    }
    (m.build > 0 && !m.tag.is_empty()).then_some(m)
}

/// 업데이트 한 번. 새것을 받아 두었으면 true.
pub fn run(root: &Path) -> Result<bool, String> {
    let Some(home) = home(root) else { return Ok(false) };
    let Some(_lock) = lock() else { return Ok(false) };
    fs::create_dir_all(home.join("units")).map_err(|e| e.to_string())?;
    // 자동 시험에서만 다른 주소를 씀
    let test = std::env::var("STARWORKS_UPDATE_URL").ok();
    let mut text = String::new();
    let manifest = test.as_ref().map_or(MANIFEST.into(), |t| format!("{t}/update.txt"));
    fetch(&manifest, |r| r.take(1 << 20).read_to_string(&mut text).map(|_| ()))?;   // 인터넷이 없으면 여기서 끝: 다음에 열 때 다시
    let m = parse(&text).ok_or("목록을 읽지 못했습니다")?;
    let old = listed(&home);
    let using = active(root);
    let mut next = vec![];
    let mut wanted = vec![];
    for o in &m.offers {
        let base = if o.unit.name == "launcher" { Some(Unit { name: "launcher".into(), build: build(), hash: String::new() }) } else { installed(root, &o.unit.name) };
        let Some(base) = base else { continue };       // 깔지 않은 프로그램
        let current = using.iter().find(|u| u.name == o.unit.name);
        let have = current.unwrap_or(&base);
        if base.hash == o.unit.hash { continue; }      // 설치된 것이 이미 최신
        if have.hash == o.unit.hash || have.build >= o.unit.build { next.extend(current.cloned()); continue; }
        wanted.push(o);
    }
    let status = |s: &str| { let _ = fs::write(home.join("status.txt"), format!("{s} {}\n", m.version)); };
    if !wanted.is_empty() { status("downloading"); }
    for o in &wanted {
        let from = test.as_ref().map_or(format!("{FILES}{}", m.tag), |t| t.clone());
        if let Err(e) = get(o, &format!("{from}/{}", o.file), &home) { status("failed"); return Err(format!("{}: {e}", o.file)); }
        next.push(o.unit.clone());
    }
    // 다 받은 뒤 한꺼번에 바꿈
    if next != old {
        let list: String = next.iter().map(|u| format!("{} {} {}\n", u.name, u.build, u.hash)).collect();
        let tmp = home.join("active.tmp");
        fs::write(&tmp, list).and_then(|_| fs::rename(&tmp, home.join("active.txt"))).map_err(|e| e.to_string())?;
    }
    status("latest");
    let _ = fs::write(home.join("checked.txt"), now().to_string());
    Ok(!wanted.is_empty())
}

fn get(o: &Offer, url: &str, home: &Path) -> Result<(), String> {
    let err = |e: std::io::Error| e.to_string();
    let to = o.unit.dir(home);
    let tmp = home.join("units").join(format!(".new-{}", o.unit.name));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp).map_err(err)?;
    let packed = tmp.join(".packed");
    let mut sum = Sha256::new();
    let mut size = 0;
    fetch(url, |r| {
        let mut f = File::create(&packed)?;
        let mut r = r.take(o.size + 1);
        let mut buf = vec![0; 1 << 16];
        loop {
            let n = r.read(&mut buf)?;
            if n == 0 { return f.flush(); }
            size += n as u64;
            sum.update(&buf[..n]);
            f.write_all(&buf[..n])?;
        }
    })?;
    if size != o.size || hex(&sum.finalize()) != o.sha { return Err("받은 내용이 목록과 다릅니다".into()); }
    let data = flate2::read::GzDecoder::new(File::open(&packed).map_err(err)?);
    if o.unit.name == "launcher" { launcher(data, &tmp.join(EXE), o.unit.build)?; } else { unpack(data, &tmp)?; }
    fs::remove_file(&packed).map_err(err)?;
    if to.exists() { fs::remove_dir_all(&to).map_err(err)?; }
    fs::rename(&tmp, &to).map_err(err)
}

fn unpack(data: impl Read, to: &Path) -> Result<(), String> {
    let mut tar = tar::Archive::new(data);
    tar.set_preserve_mtime(false);
    for e in tar.entries().map_err(|e| e.to_string())? {
        let mut e = e.map_err(|e| e.to_string())?;
        if !e.header().entry_type().is_file() { return Err("파일이 아닌 것이 들어 있습니다".into()); }
        if !e.unpack_in(to).map_err(|e| e.to_string())? { return Err("폴더 밖으로 나가는 경로가 있습니다".into()); }
    }
    Ok(())
}

/// 새 실행 파일은 실제로 켜지는지 본 뒤에만 씀.
fn launcher(mut data: impl Read, to: &Path, build: u64) -> Result<(), String> {
    let mut f = File::create(to).map_err(|e| e.to_string())?;
    std::io::copy(&mut data, &mut f).map_err(|e| e.to_string())?;
    drop(f);
    #[cfg(unix)]
    { use std::os::unix::fs::PermissionsExt; fs::set_permissions(to, fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?; }
    let mut c = Command::new(to);
    quiet(&mut c);
    let out = c.arg("build").output().map_err(|e| format!("새 실행 파일이 켜지지 않습니다: {e}"))?;
    if out.status.success() && String::from_utf8_lossy(&out.stdout).trim() == build.to_string() { Ok(()) } else { Err("새 실행 파일이 켜지지 않습니다".into()) }
}

/// 운영체제에 들어 있는 curl 로 받음 (윈도우 10·맥 기본, 리눅스는 없으면 업데이트를 건너뜀).
/// 받은 것은 표준 출력으로 읽으므로 한글 사용자 이름이 든 경로를 넘기지 않음.
fn fetch(url: &str, read: impl FnOnce(&mut dyn Read) -> std::io::Result<()>) -> Result<(), String> {
    let curl = if cfg!(windows) { PathBuf::from(std::env::var_os("SystemRoot").unwrap_or("C:\\Windows".into())).join("System32\\curl.exe") }
        else if cfg!(target_os = "macos") { "/usr/bin/curl".into() } else { "curl".into() };
    let mut c = Command::new(curl);
    quiet(&mut c);
    c.args(["-q", "-fsSL", "--connect-timeout", "10", "--speed-limit", "1000", "--speed-time", "60"]);
    if std::env::var_os("STARWORKS_UPDATE_URL").is_none() { c.args(["--proto", "=https"]); }
    let mut p = c.arg(url).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| format!("curl: {e}"))?;
    let done = read(p.stdout.as_mut().unwrap());
    drop(p.stdout.take());
    let ok = p.wait().is_ok_and(|s| s.success());
    done.map_err(|e| e.to_string())?;
    if ok { Ok(()) } else { Err("받지 못했습니다".into()) }
}

/// 윈도우에서 검은 창이 뜨지 않게.
fn quiet(_c: &mut Command) {
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; _c.creation_flags(0x0800_0000); }
}

fn hex(b: &[u8]) -> String { b.iter().map(|b| format!("{b:02x}")).collect() }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_manifest() {
        let m = parse(&format!("starworks-update 1\nbuild 7\nversion 2026.12.27\ntag offline-2026.12.27\nunit cadpro ab12 ff 10 u.tar.gz\nlauncher {OS} cd34 ee 5 l.gz\nlauncher other cd34 ee 5 l.gz\nlater x\n")).unwrap();
        assert_eq!((m.build, m.offers.len()), (7, 2));
        assert_eq!(m.offers[1].unit, Unit { name: "launcher".into(), build: 7, hash: "cd34".into() });
        assert!(parse("<html>").is_none());
        assert!(parse("starworks-update 1\nbuild 7\ntag t\nunit ../x ab ff 10 u\n").is_none());
        assert!(parse("starworks-update 1\nbuild 7\ntag t\nunit x ab ff 10 ../../u\n").is_none());
    }

    #[test]
    fn newer_installer_wins() {
        let dir = std::env::temp_dir().join(format!("sw-update-{}", std::process::id()));
        let root = dir.join("www");
        fs::create_dir_all(root.join("__units")).unwrap();
        if cfg!(target_os = "macos") { return; }   // 맥은 사용자 폴더를 쓰므로 설치 시험에서 봄
        let put = |build: u64| fs::write(root.join("__units/cadpro"), format!("{build} old\n")).unwrap();
        fs::create_dir_all(dir.join("update/units/cadpro-new")).unwrap();
        fs::write(dir.join("update/active.txt"), "cadpro 5 new\nhwp 5 new\n").unwrap();
        put(4);
        assert_eq!(active(&root).len(), 1);
        assert_ne!(state(&active(&root)), crate::VERSION);
        put(6);
        assert!(active(&root).is_empty());
        assert_eq!(state(&active(&root)), crate::VERSION);
        fs::remove_dir_all(dir).unwrap();
    }
}
