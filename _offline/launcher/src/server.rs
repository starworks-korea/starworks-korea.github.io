//! 아주 작은 정적 파일 서버. 127.0.0.1 에만 열리고 읽기만 합니다.

use std::fs::File;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, UNIX_EPOCH};

use crate::update;

struct Request { method: String, path: String, host: String, etag: String, ours: bool, worker: bool, close: bool }

/// 켤 때 정한 화면 폴더들. 도는 동안 새 판을 받아도 바뀌지 않아 옛 화면과 새 화면이 섞이지 않음.
struct Site { www: PathBuf, roots: Vec<(PathBuf, String)>, state: String, port: u16 }

pub fn run(www: &Path, ports: std::ops::Range<u16>) -> Result<(), String> {
    let units = update::active(www);
    let state = update::state(&units);
    let roots = update::roots(www, &units).into_iter()
        .map(|(d, tag)| d.canonicalize().map(|d| (d, tag)).map_err(|e| format!("{}: {e}", d.display()))).collect::<Result<Vec<_>, _>>()?;
    if ports.clone().any(|p| crate::is_same(p, &state)) { return Ok(()); }   // 아이콘을 빠르게 두 번 눌러도 하나만
    let (listener, port) = ports.into_iter()
        .find_map(|p| TcpListener::bind((Ipv4Addr::LOCALHOST, p)).ok().map(|l| (l, p)))
        .ok_or("쓸 수 있는 주소 번호가 없습니다.")?;
    println!("http://127.0.0.1:{port}/");
    let site = Arc::new(Site { www: www.into(), roots, state, port });
    { let site = site.clone(); std::thread::spawn(move || update::tidy(&site.www)); }
    for stream in listener.incoming().flatten() {
        let site = site.clone();
        std::thread::spawn(move || { let _ = serve(stream, &site); });
    }
    Ok(())
}

fn serve(stream: TcpStream, site: &Site) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(60)))?;
    stream.set_nodelay(true)?;
    let mut input = BufReader::new(stream.try_clone()?);
    let mut out = stream;
    while let Some(q) = read_request(&mut input)? {
        answer(&q, &mut out, site)?;
        if q.close { break; }
    }
    Ok(())
}

fn read_request(input: &mut impl BufRead) -> std::io::Result<Option<Request>> {
    let mut head = input.take(32 * 1024);   // 머리글이 비정상으로 길면 끊음
    let mut line = String::new();
    if head.read_line(&mut line)? == 0 { return Ok(None); }
    let mut first = line.split_whitespace();
    let (Some(method), Some(target)) = (first.next(), first.next()) else { return Ok(None) };
    let mut q = Request {
        method: method.into(), path: target.split(['?', '#']).next().unwrap_or("/").into(),
        host: String::new(), etag: String::new(), ours: false, worker: false, close: false,
    };
    loop {
        let mut line = String::new();
        if head.read_line(&mut line)? == 0 { return Ok(None); }
        let line = line.trim_end();
        if line.is_empty() { break; }
        let Some((name, value)) = line.split_once(':') else { continue };
        let value = value.trim();
        match name.to_ascii_lowercase().as_str() {
            "host" => q.host = value.into(),
            "if-none-match" => q.etag = value.into(),
            "x-starworks" => q.ours = true,
            "service-worker" => q.worker = true,
            "connection" => q.close = value.eq_ignore_ascii_case("close"),
            "content-length" if value != "0" => q.close = true,   // 본문은 읽지 않으므로 이어 쓰지 않음
            "transfer-encoding" => q.close = true,
            _ => {}
        }
    }
    Ok(Some(q))
}

fn answer(q: &Request, out: &mut TcpStream, site: &Site) -> std::io::Result<()> {
    let port = site.port;
    // 다른 사이트가 자기 주소를 127.0.0.1 로 돌려 읽어 가는 것(DNS rebinding)을 막음
    if q.host != format!("127.0.0.1:{port}") && q.host != format!("localhost:{port}") {
        return text(out, q, "403 Forbidden", "forbidden");
    }
    match (q.method.as_str(), q.path.as_str()) {
        ("GET", "/__sw/ping") => return text(out, q, "200 OK", &format!("starworks-offline {}\n", site.state)),
        ("GET", "/__sw/update") => return text(out, q, "200 OK", &update::status(&site.www, &site.state)),
        // 우리 머리글은 다른 사이트가 사전 확인 없이 붙일 수 없음
        ("POST", "/__sw/quit") if q.ours => { text(out, q, "200 OK", "bye\n")?; std::process::exit(0) }
        ("GET" | "HEAD", _) => {}
        _ => return text(out, q, "405 Method Not Allowed", "method not allowed"),
    }
    // 서비스 워커는 등록하지 않음: 파일이 늘 디스크에 있어 필요 없고, 새 판을 설치한 뒤 옛 화면이 남는 원인이 됨
    if q.worker { return text(out, q, "404 Not Found", "no service worker in the offline edition"); }
    // 홈페이지로 돌아가는 링크는 설치판 첫 화면으로
    if matches!(q.path.as_str(), "/index.html" | "/tools.html" | "/ko" | "/ko/" | "/ko/index.html" | "/ko/tools.html" | "/tools/" | "/tools") {
        return redirect(out, q, "/");
    }
    for (root, tag) in &site.roots {
        let Some(mut file) = resolve(root, &q.path) else { continue };
        if file.is_dir() {
            file.push("index.html");
            if !file.is_file() { continue; }   // 같은 폴더를 여러 묶음이 나눠 가질 수 있음
            if !q.path.ends_with('/') { return redirect(out, q, &format!("{}/", q.path)); }
        }
        return send(out, q, &file, tag);
    }
    text(out, q, "404 Not Found", "not found")
}

/// 주소를 www 안의 파일로. 밖으로 나가는 경로는 None.
fn resolve(root: &Path, url: &str) -> Option<PathBuf> {
    let rel = decode(url.strip_prefix('/')?)?;
    if rel.contains(['\\', ':', '\0']) { return None; }
    let rel = Path::new(&rel);
    if !rel.components().all(|c| matches!(c, Component::Normal(_))) { return None; }
    let full = root.join(rel).canonicalize().ok()?;
    full.starts_with(root).then_some(full)
}

fn decode(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut v = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let hex = std::str::from_utf8(b.get(i + 1..i + 3)?).ok()?;
            v.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else { v.push(b[i]); i += 1; }
    }
    String::from_utf8(v).ok()
}

fn send(out: &mut TcpStream, q: &Request, path: &Path, tag: &str) -> std::io::Result<()> {
    let Ok(file) = File::open(path) else { return text(out, q, "404 Not Found", "not found") };
    let meta = file.metadata()?;
    let time = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
    let etag = format!("\"{tag}-{:x}-{:x}\"", meta.len(), time);
    let same = q.etag == etag;
    let mut head = format!("HTTP/1.1 {}\r\nETag: {etag}\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\n",
        if same { "304 Not Modified" } else { "200 OK" });
    if !same { head += &format!("Content-Type: {}\r\nContent-Length: {}\r\n", mime(path), meta.len()); }
    // 3D CAD 의 여러 스레드 계산에 필요(홈페이지에서는 서비스 워커가 붙임)
    head += "Cross-Origin-Resource-Policy: same-origin\r\n";
    if q.path.starts_with("/tools/cadpro/") {
        head += "Cross-Origin-Opener-Policy: same-origin\r\nCross-Origin-Embedder-Policy: require-corp\r\n";
    }
    out.write_all((head + "\r\n").as_bytes())?;
    if !same && q.method == "GET" { std::io::copy(&mut file.take(meta.len()), out)?; }
    Ok(())
}

fn text(out: &mut TcpStream, q: &Request, status: &str, body: &str) -> std::io::Result<()> {
    write!(out, "HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\n\r\n{}",
        body.len(), if q.method == "HEAD" { "" } else { body })
}

fn redirect(out: &mut TcpStream, _q: &Request, to: &str) -> std::io::Result<()> {
    write!(out, "HTTP/1.1 302 Found\r\nLocation: {to}\r\nContent-Length: 0\r\nCache-Control: no-store\r\n\r\n")
}

fn mime(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" => "application/json; charset=utf-8",
        "webmanifest" => "application/manifest+json; charset=utf-8",
        "txt" | "md" | "tsv" | "csv" | "py" => "text/plain; charset=utf-8",
        "wasm" => "application/wasm",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "pdf" => "application/pdf",
        "zip" => "application/zip",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_inside_root() {
        let dir = std::env::temp_dir().join(format!("sw-offline-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("www/한글")).unwrap();
        std::fs::write(dir.join("secret.txt"), "x").unwrap();
        std::fs::write(dir.join("www/한글/a b.txt"), "x").unwrap();
        let root = dir.join("www").canonicalize().unwrap();
        assert!(resolve(&root, "/%ED%95%9C%EA%B8%80/a%20b.txt").is_some());
        assert_eq!(resolve(&root, "/"), Some(root.clone()));
        for bad in ["/../secret.txt", "/%2e%2e/secret.txt", "/..%5csecret.txt", "/C:/x", "//etc/passwd", "/%zz", "secret.txt"] {
            assert!(resolve(&root, bad).is_none(), "{bad}");
        }
        std::fs::remove_dir_all(dir).unwrap();
    }
}
