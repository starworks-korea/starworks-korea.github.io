//! 스타웍스 오프라인 설치판의 실행 파일.
//!
//! 설치된 화면 파일(www)을 내 컴퓨터 안 주소(127.0.0.1)로만 내주고 크롬을 엽니다.
//!   starworks [open [/경로]]          서버가 없으면 띄우고 크롬으로 엽니다 (아이콘을 누를 때)
//!   starworks serve [--root 폴더]     서버만 실행합니다
//!   starworks quit                    서버를 끝냅니다 (제거·새 판 설치 전에)
//!   starworks update                  깃허브에서 새 판을 확인해 받아 둡니다 (열 때마다 뒤에서 저절로 실행)
//!   starworks build                   빌드 번호
#![cfg_attr(windows, windows_subsystem = "windows")]

mod server;
mod update;

use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// 주소가 바뀌면 브라우저에 저장된 설정이 따로 놀기 때문에 되도록 첫 번호를 씁니다.
pub const PORTS: std::ops::Range<u16> = 47620..47630;
pub const VERSION: &str = match option_env!("OFFLINE_VERSION") { Some(v) => v, None => "dev" };

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let result = match args.first().map(String::as_str) {
        Some("serve") => server::run(&root(&args), PORTS),
        Some("quit") => { quit(); Ok(()) }
        Some("update") => update::run(&root(&args)).map(|new| println!("{}", if new { "새 판을 받았습니다. 다음에 열 때 바뀝니다." } else { "최신 판입니다." }))
            .or_else(|e| { eprintln!("{e}"); std::process::exit(1) }),   // 뒤에서 도는 일이라 알림 창은 띄우지 않음
        Some("build") => { println!("{}", update::build()); Ok(()) }
        Some("open") => open(args.get(1).map(String::as_str).filter(|p| p.starts_with('/')).unwrap_or("/"), &root(&args)),
        None => open(&start_path(), &root(&args)),
        Some(other) => Err(format!("모르는 명령입니다: {other}")),
    };
    if let Err(e) = result {
        alert(&e);
        std::process::exit(1);
    }
}

fn root(args: &[String]) -> PathBuf {
    if let Some(i) = args.iter().position(|a| a == "--root") {
        if let Some(p) = args.get(i + 1) { return p.into(); }
    }
    let exe = std::env::current_exe().and_then(|p| p.canonicalize()).unwrap_or_default();
    let beside = exe.parent().unwrap_or(Path::new(".")).join("www");
    if cfg!(target_os = "macos") && !beside.is_dir() {
        return "/Library/Application Support/StarWorksOffline/www".into();
    }
    beside
}

/// 우리 서버면 판 이름을 돌려줍니다. 다른 프로그램이 쓰는 번호면 None.
fn ping(port: u16) -> Option<String> {
    let body = request(port, "GET /__sw/ping HTTP/1.1")?;
    body.strip_prefix("starworks-offline ").map(|v| v.trim().to_string())
}

pub fn is_same(port: u16, state: &str) -> bool { ping(port).as_deref() == Some(state) }

fn request(port: u16, line: &str) -> Option<String> {
    let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_millis(300)).ok()?;
    s.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    write!(s, "{line}\r\nHost: 127.0.0.1:{port}\r\nX-StarWorks: 1\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").ok()?;
    let mut text = Vec::new();
    s.take(4096).read_to_end(&mut text).ok()?;
    let text = String::from_utf8_lossy(&text).into_owned();
    text.split_once("\r\n\r\n").map(|(_, b)| b.to_string())
}

fn running() -> Option<(u16, String)> {
    PORTS.into_iter().find_map(|p| ping(p).map(|v| (p, v)))
}

fn quit() {
    for port in PORTS {
        if ping(port).is_some() { request(port, "POST /__sw/quit HTTP/1.1"); }
    }
    let end = Instant::now() + Duration::from_secs(5);
    while running().is_some() && Instant::now() < end { std::thread::sleep(Duration::from_millis(100)); }
}

fn open(path: &str, root: &Path) -> Result<(), String> {
    if hand_over(path, root) { return Ok(()); }
    let mut found = running();
    let state = update::state(&update::active(root));
    if found.as_ref().is_some_and(|(_, v)| *v != state) { quit(); found = None; }   // 새 판을 설치했거나 받아 둔 뒤
    let port = match found {
        Some((p, _)) => p,
        None => { spawn_server(root)?; wait_server()? }
    };
    let opened = browse(&format!("http://127.0.0.1:{port}{path}"));
    if update::due(root) { let _ = spawn_self("update", root); }
    opened
}

/// 업데이트로 받아 둔 더 새 실행 파일이 있으면 그쪽에 맡김 (설치된 실행 파일은 맥에서 암호 없이 바꿀 수 없음).
fn hand_over(path: &str, root: &Path) -> bool {
    const MARK: &str = "STARWORKS_HANDED_OVER";
    if std::env::var_os(MARK).is_some() { return false; }
    let Some(exe) = update::newer_launcher(root) else { return false };
    let mut c = Command::new(exe);
    c.arg("open").arg(path).arg("--root").arg(root).env(MARK, "1");
    #[cfg(unix)]
    { use std::os::unix::process::CommandExt; let _ = c.exec(); false }   // 성공하면 돌아오지 않음
    #[cfg(not(unix))]
    { c.spawn().is_ok() }
}

fn wait_server() -> Result<u16, String> {
    let end = Instant::now() + Duration::from_secs(15);
    while Instant::now() < end {
        if let Some((p, _)) = running() { return Ok(p); }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err("프로그램을 시작하지 못했습니다. 다시 설치해 주세요.".into())
}

fn spawn_server(root: &Path) -> Result<(), String> {
    if !root.join("index.html").is_file() {
        return Err(format!("화면 파일이 없습니다. 다시 설치해 주세요.\n{}", root.display()));
    }
    spawn_self("serve", root)
}

/// 이 실행 파일을 뒤에서 따로 돌게 띄움.
fn spawn_self(command: &str, root: &Path) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut c = Command::new(exe);
    c.arg(command).arg("--root").arg(root).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(unix)]
    { use std::os::unix::process::CommandExt; c.process_group(0); }
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0000_0008 | 0x0000_0200); }   // DETACHED_PROCESS | NEW_PROCESS_GROUP
    c.spawn().map(|_| ()).map_err(|e| format!("프로그램을 시작하지 못했습니다: {e}"))
}

/// 크롬 → 엣지(윈도우·리눅스)·크로미움(리눅스) → 기본 브라우저 순서.
fn browse(url: &str) -> Result<(), String> {
    if std::env::var_os("STARWORKS_NO_BROWSER").is_some() { return Ok(()); }   // 자동 시험용
    #[cfg(windows)]
    {
        for sub in [r"Google\Chrome\Application\chrome.exe", r"Microsoft\Edge\Application\msedge.exe"] {
            for var in ["ProgramFiles", "ProgramFiles(x86)", "LocalAppData"] {
                let Some(dir) = std::env::var_os(var) else { continue };
                let exe = Path::new(&dir).join(sub);
                if exe.is_file() && Command::new(exe).arg(url).spawn().is_ok() { return Ok(()); }
            }
        }
        if Command::new("rundll32").args(["url.dll,FileProtocolHandler", url]).spawn().is_ok() { return Ok(()); }
    }
    #[cfg(target_os = "macos")]
    for args in [&["-b", "com.google.Chrome", url][..], &[url][..]] {
        if Command::new("/usr/bin/open").args(args).stderr(Stdio::null()).status().is_ok_and(|s| s.success()) { return Ok(()); }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    for exe in ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "xdg-open"] {
        if Command::new(exe).arg(url).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().is_ok() { return Ok(()); }
    }
    Err(format!("브라우저를 열지 못했습니다. 크롬 주소창에 직접 넣어 주세요.\n{url}"))
}

fn alert(text: &str) {
    eprintln!("{text}");
    if std::env::var_os("STARWORKS_NO_BROWSER").is_some() { return; }
    #[cfg(windows)]
    {
        #[link(name = "user32")]
        extern "system" { fn MessageBoxW(h: *mut core::ffi::c_void, t: *const u16, c: *const u16, f: u32) -> i32; }
        let w = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
        unsafe { MessageBoxW(std::ptr::null_mut(), w(text).as_ptr(), w("스타웍스 프로그램").as_ptr(), 0x30); }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        // 리눅스: 데스크톱마다 있는 알림 창 도구 중 먼저 되는 것
        let tries: [(&str, Vec<&str>); 3] = [
            ("zenity", vec!["--warning", "--title=스타웍스 프로그램", "--text", text]),
            ("kdialog", vec!["--title", "스타웍스 프로그램", "--sorry", text]),
            ("notify-send", vec!["스타웍스 프로그램", text]),
        ];
        for (exe, args) in tries {
            if Command::new(exe).args(&args).stderr(Stdio::null()).status().is_ok() { break; }
        }
    }
    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("/usr/bin/osascript")
            .args(["-e", "on run a", "-e", "display alert \"스타웍스 프로그램\" message (item 1 of a)", "-e", "end run", text]).status();
    }
}

/// 프로그램별 설치판: 앱 안 start.txt(맥: Contents/Resources/start.txt, 윈도우: 실행 파일 옆)에 적힌 화면을 엽니다.
/// 없으면 첫 화면(/). 윈도우 바로가기는 `open /경로` 인자로 바로 넘깁니다.
fn start_path() -> String {
    let exe = std::env::current_exe().and_then(|p| p.canonicalize()).unwrap_or_default();
    let dir = exe.parent().unwrap_or(Path::new("."));
    for f in [dir.join("../Resources/start.txt"), dir.join("start.txt")] {
        if let Ok(s) = std::fs::read_to_string(&f) {
            let s = s.trim();
            if s.starts_with('/') && !s.contains("..") { return s.to_string(); }
        }
    }
    "/".into()
}
