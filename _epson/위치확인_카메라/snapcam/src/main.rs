//! snapcam: 로봇 위치를 사진 한 장씩으로 확인하는 카메라 프로그램 (오렌지파이용)
mod calib;
mod pic;
mod sim;
mod v4l2;

use calib::{Homography, Point};
use image::RgbImage;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tiny_http::{Header, Method, Request, Response, Server};

const UI: &str = include_str!("ui.html");

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Config {
    #[serde(default = "d_listen")]
    listen: String,
    #[serde(default)]
    key: String,
    dir: PathBuf,
    #[serde(default = "d_days")]
    keep_days: u64,
    #[serde(default = "d_mb")]
    keep_mb: u64,
    #[serde(rename = "camera")]
    cameras: Vec<CamCfg>,
}
fn d_listen() -> String {
    "127.0.0.1:8790".into()
}
fn d_days() -> u64 {
    30
}
fn d_mb() -> u64 {
    2000
}

#[derive(Clone, Copy, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    V4l2,
    Sim,
}

#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct CamCfg {
    name: String,
    title: String,
    kind: Kind,
    #[serde(default)]
    device: PathBuf,
    #[serde(default = "d_w")]
    width: u32,
    #[serde(default = "d_h")]
    height: u32,
    #[serde(default = "d_warm")]
    warmup_ms: u64,
    #[serde(default)]
    focus: i32,
    #[serde(default)]
    rotate: u32,
    /// 모의 카메라의 가로 시야각(도). 기본은 C270
    #[serde(default = "d_hfov")]
    hfov: f64,
}
fn d_hfov() -> f64 {
    48.8
}
fn d_w() -> u32 {
    1280
}
fn d_h() -> u32 {
    720
}
fn d_warm() -> u64 {
    1000
}

struct App {
    cfg: Config,
    /// 두 대가 동시에 USB 대역을 잡지 않도록 찍기는 한 번에 하나씩
    gate: Mutex<HashMap<String, u64>>,
    calib: RwLock<HashMap<String, Homography>>,
    last: Mutex<HashMap<String, CamOut>>,
    pose: Mutex<sim::Pose>,
}

#[derive(Clone, Serialize)]
struct CamOut {
    name: String,
    title: String,
    ok: bool,
    time: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    file: Option<PathBuf>,
    width: u32,
    height: u32,
    brightness: f32,
    ms: u128,
    simulated: bool,
    calibrated: bool,
    warn: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[derive(Default)]
struct Ask {
    tag: String,
    text: String,
    xy: Option<(f64, f64)>,
    grid: bool,
}

struct Now {
    day: String,
    clock: String,
    show: String,
    iso: String,
}
fn now() -> Now {
    let d = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let (s, ms) = (d.as_secs() as _, d.subsec_millis());
    // SAFETY: tm 은 0 으로 채워도 되는 구조체이고 localtime_r 이 채운다.
    let t = unsafe {
        let mut t: libc::tm = std::mem::zeroed();
        libc::localtime_r(&s, &mut t);
        t
    };
    let day = format!("{:04}-{:02}-{:02}", t.tm_year + 1900, t.tm_mon + 1, t.tm_mday);
    let hms = format!("{:02}:{:02}:{:02}", t.tm_hour, t.tm_min, t.tm_sec);
    let off = t.tm_gmtoff / 60;
    Now {
        clock: format!("{:02}{:02}{:02}_{ms:03}", t.tm_hour, t.tm_min, t.tm_sec),
        show: format!("{day} {hms}.{ms:03}"),
        iso: format!("{day}T{hms}.{ms:03}{}{:02}:{:02}", if off < 0 { '-' } else { '+' }, off.abs() / 60, off.abs() % 60),
        day,
    }
}

fn hash(b: &[u8]) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    b.hash(&mut h);
    h.finish()
}

/// 쓰다 멈춰도 반쪽 파일이 남지 않게 옆에 쓴 뒤 이름을 바꾼다.
fn save(path: &Path, b: &[u8]) -> Result<(), String> {
    let go = || -> std::io::Result<()> {
        if let Some(d) = path.parent() {
            fs::create_dir_all(d)?;
        }
        let tmp = path.with_extension("part");
        fs::write(&tmp, b)?;
        fs::rename(&tmp, path)
    };
    go().map_err(|e| format!("사진을 저장하지 못했습니다: {e} ({})", path.display()))
}

impl App {
    fn new(cfg: Config) -> Result<Self, String> {
        let addr: SocketAddr = cfg.listen.parse().map_err(|_| format!("listen 주소가 이상합니다: {}", cfg.listen))?;
        if !addr.ip().is_loopback() && cfg.key.len() < 8 {
            return Err("다른 기기에서 접속하게 열려면 key 를 8자 이상으로 정해야 합니다".into());
        }
        if cfg.cameras.is_empty() {
            return Err("설정에 [[camera]] 가 없습니다".into());
        }
        for (i, c) in cfg.cameras.iter().enumerate() {
            if c.name.is_empty() || !c.name.chars().all(|k| k.is_ascii_alphanumeric()) || ["all", "both"].contains(&c.name.as_str()) {
                return Err(format!("카메라 name 은 영문·숫자만 됩니다: {}", c.name));
            }
            if cfg.cameras[..i].iter().any(|o| o.name == c.name) {
                return Err(format!("카메라 name 이 겹칩니다: {}", c.name));
            }
            if c.kind == Kind::V4l2 && cfg.cameras[..i].iter().any(|o| o.kind == Kind::V4l2 && o.device == c.device) {
                return Err(format!("두 카메라의 device 가 같습니다: {}", c.device.display()));
            }
            if ![0, 90, 180, 270].contains(&c.rotate) {
                return Err("rotate 는 0, 90, 180, 270 중 하나입니다".into());
            }
        }
        fs::create_dir_all(&cfg.dir).map_err(|e| format!("사진 폴더를 만들지 못했습니다: {e} ({})", cfg.dir.display()))?;
        let mut cal = HashMap::new();
        for c in &cfg.cameras {
            if let Ok(s) = fs::read_to_string(cfg.dir.join(format!("calib_{}.json", c.name))) {
                match serde_json::from_str(&s) {
                    Ok(h) => { cal.insert(c.name.clone(), h); }
                    Err(e) => eprintln!("{} 눈금 맞춤 파일을 읽지 못해 건너뜁니다: {e}", c.name),
                }
            }
        }
        Ok(Self { cfg, gate: Mutex::default(), calib: RwLock::new(cal), last: Mutex::default(), pose: Mutex::default() })
    }

    fn cam(&self, name: &str) -> Option<&CamCfg> {
        self.cfg.cameras.iter().find(|c| c.name == name)
    }

    /// 이름이 똑같은 카메라, 없으면 그 이름으로 시작하는 카메라 모두 (top → top1, top2)
    fn group(&self, name: &str) -> Vec<&CamCfg> {
        match self.cam(name) {
            Some(c) => vec![c],
            None if name.is_empty() => vec![],
            None => self.cfg.cameras.iter().filter(|c| name == "all" || c.name.starts_with(name)).collect(),
        }
    }

    /// 새로 한 장 찍어 저장한다. 실패하면 이유만 돌려주고 옛 사진으로 대신하지 않는다.
    fn shoot(&self, c: &CamCfg, ask: &Ask) -> (CamOut, Option<RgbImage>) {
        let mut out = CamOut {
            name: c.name.clone(), title: c.title.clone(), ok: false, time: String::new(), url: None, file: None, width: 0, height: 0,
            brightness: 0.0, ms: 0, simulated: c.kind == Kind::Sim, calibrated: false, warn: vec![], error: None,
        };
        let r = self.shoot_inner(c, ask, &mut out);
        if out.time.is_empty() {
            out.time = now().iso;
        }
        let img = match r {
            Ok(i) => { out.ok = true; Some(i) }
            Err(e) => {
                eprintln!("{} 카메라: {e}", c.name);
                out.error = Some(e);
                None
            }
        };
        self.last.lock().unwrap_or_else(|e| e.into_inner()).insert(c.name.clone(), out.clone());
        (out, img)
    }

    fn shoot_inner(&self, c: &CamCfg, ask: &Ask, out: &mut CamOut) -> Result<RgbImage, String> {
        let mut seen = self.gate.lock().unwrap_or_else(|e| e.into_inner());
        let t0 = std::time::Instant::now();
        let (img, t) = match c.kind {
            Kind::V4l2 => {
                let o = v4l2::Opt { width: c.width, height: c.height, warmup: Duration::from_millis(c.warmup_ms.min(10_000)), focus: c.focus };
                let f = v4l2::grab(&c.device, &o)?;
                let t = now();
                out.warn.extend(f.notes);
                // 실제 카메라는 화소 잡음 때문에 똑같은 파일이 두 번 나오지 않는다.
                let h = hash(&f.jpeg);
                if seen.insert(c.name.clone(), h) == Some(h) {
                    out.warn.push("직전 사진과 완전히 같음(카메라 멈춤 의심)".into());
                }
                (pic::decode(&f.jpeg)?, t)
            }
            Kind::Sim => {
                let v = match c.name.as_str() {
                    "side" => sim::View::side(1500.0, c.hfov),
                    "top1" => sim::View::top(-300.0, 450.0, 1500.0, c.hfov),
                    "top2" => sim::View::top(300.0, 450.0, 1500.0, c.hfov),
                    _ => sim::View::top(0.0, 300.0, 1500.0, c.hfov),
                };
                let p = self.pose.lock().unwrap_or_else(|e| e.into_inner()).clone();
                (sim::render(&v, &p, c.width, c.height), now())
            }
        };
        drop(seen);
        out.time = t.iso.clone();
        out.ms = t0.elapsed().as_millis();
        let mut img = pic::rotate(img, c.rotate);
        (out.width, out.height) = img.dimensions();
        out.brightness = pic::brightness(&img);
        if out.brightness < 25.0 {
            out.warn.push("너무 어두움(조명 확인)".into());
        } else if out.brightness > 235.0 {
            out.warn.push("너무 밝음".into());
        }
        let cal = self.calib.read().unwrap_or_else(|e| e.into_inner());
        if let Some(h) = cal.get(&c.name) {
            if h.size != img.dimensions() {
                out.warn.push("사진 크기가 바뀌어 눈금을 다시 맞춰야 함".into());
            } else {
                out.calibrated = true;
                if ask.grid {
                    pic::grid(&mut img, h);
                }
                if let Some((x, y)) = ask.xy {
                    if h.inside(x, y) {
                        pic::cross(&mut img, h.to_px(x, y), &format!("작업면 X{x:.1} Y{y:.1}"));
                    } else if !cal.values().any(|o| o.inside(x, y)) {
                        out.warn.push("기대 위치가 눈금 범위 밖".into());
                    }
                }
            }
        }
        drop(cal);
        let mut s = format!("{}  {}", c.title, t.show);
        if out.simulated {
            s = format!("[모의 사진] {s}");
        }
        for k in [&ask.tag, &ask.text] {
            if !k.is_empty() {
                s = format!("{s}  {k}");
            }
        }
        let img = pic::with_bar(&img, &s, &out.warn.join(", "));
        let tag = if ask.tag.is_empty() { String::new() } else { format!("_{}", ask.tag) };
        let rel = format!("{}/{}_{}{tag}.jpg", t.day, t.clock, c.name);
        let file = self.cfg.dir.join("photos").join(&rel);
        save(&file, &pic::encode(&img, 88))?;
        out.url = Some(format!("/photos/{rel}"));
        out.file = Some(file);
        Ok(img)
    }

    fn shot(&self, ask: &Ask) -> (bool, serde_json::Value) {
        let t = now();
        let (mut cams, mut imgs) = (vec![], vec![]);
        for c in &self.cfg.cameras {
            let (o, i) = self.shoot(c, ask);
            cams.push(o);
            imgs.extend(i);
        }
        let ok = cams.iter().all(|c| c.ok);
        let mut sheet = None;
        if ok && imgs.len() > 1 {
            let rel = format!("{}/{}_both.jpg", t.day, t.clock);
            if save(&self.cfg.dir.join("photos").join(&rel), &pic::encode(&pic::sheet(&imgs), 85)).is_ok() {
                sheet = Some(format!("/photos/{rel}"));
            }
        }
        self.sweep();
        (ok, serde_json::json!({"ok": ok, "id": format!("{}_{}", t.day, t.clock), "time": t.iso, "tag": ask.tag, "sheet": sheet, "cams": cams}))
    }

    fn photos(&self) -> Vec<(SystemTime, u64, PathBuf)> {
        let mut v = vec![];
        for d in fs::read_dir(self.cfg.dir.join("photos")).into_iter().flatten().flatten() {
            for f in fs::read_dir(d.path()).into_iter().flatten().flatten() {
                if let Ok(m) = f.metadata() {
                    if m.is_file() {
                        v.push((m.modified().unwrap_or(UNIX_EPOCH), m.len(), f.path()));
                    }
                }
            }
        }
        v.sort();
        v
    }

    /// 오래된 사진부터 지워 저장 카드가 차지 않게 한다. photos 폴더 안의 파일만 지운다.
    fn sweep(&self) {
        let v = self.photos();
        let mut total: u64 = v.iter().map(|f| f.1).sum();
        let old = Duration::from_secs(self.cfg.keep_days.max(1) * 86400);
        for (t, n, p) in v {
            let aged = SystemTime::now().duration_since(t).is_ok_and(|a| a > old);
            if !aged && total <= self.cfg.keep_mb.max(50) * 1_000_000 {
                break;
            }
            if fs::remove_file(&p).is_ok() {
                total -= n;
                if let Some(d) = p.parent() {
                    let _ = fs::remove_dir(d); // 빈 날짜 폴더만 지워진다
                }
            }
        }
    }

    fn set_calib(&self, body: &str) -> Result<serde_json::Value, String> {
        #[derive(Deserialize)]
        struct In {
            cam: String,
            width: u32,
            height: u32,
            points: Vec<Point>,
        }
        let i: In = serde_json::from_str(body).map_err(|e| format!("보낸 내용이 이상합니다: {e}"))?;
        self.cam(&i.cam).ok_or("그런 카메라가 없습니다")?;
        let file = self.cfg.dir.join(format!("calib_{}.json", i.cam));
        let mut m = self.calib.write().unwrap_or_else(|e| e.into_inner());
        if i.points.is_empty() {
            m.remove(&i.cam);
            let _ = fs::remove_file(file);
            return Ok(serde_json::json!({"ok": true, "cleared": true}));
        }
        if i.points.len() > 100 {
            return Err("점이 너무 많습니다".into());
        }
        let h = Homography::fit(i.points, (i.width, i.height))?;
        save(&file, serde_json::to_string_pretty(&h).map_err(|e| e.to_string())?.as_bytes())?;
        let r = serde_json::json!({"ok": true, "points": h.points.len(), "max_err_px": h.max_err_px});
        m.insert(i.cam, h);
        Ok(r)
    }
}

fn unescape(s: &str) -> String {
    let b = s.as_bytes();
    let (mut o, mut i) = (vec![], 0);
    while i < b.len() {
        let hex = b.get(i + 1..i + 3).and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok());
        match (b[i], hex) {
            (b'%', Some(v)) => { o.push(v); i += 3; }
            (b'+', _) => { o.push(b' '); i += 1; }
            (c, _) => { o.push(c); i += 1; }
        }
    }
    String::from_utf8_lossy(&o).into_owned()
}

fn hdr(k: &str, v: &str) -> Header {
    Header::from_bytes(k, v).expect("머리글")
}
type Reply = Response<std::io::Cursor<Vec<u8>>>;
fn send(code: u16, kind: &str, body: Vec<u8>) -> Reply {
    Response::from_data(body).with_status_code(code).with_header(hdr("Content-Type", kind)).with_header(hdr("Cache-Control", "no-store")).with_header(hdr("X-Content-Type-Options", "nosniff"))
}
fn json(code: u16, v: &serde_json::Value) -> Reply {
    send(code, "application/json; charset=utf-8", v.to_string().into_bytes())
}
fn fail(code: u16, s: &str) -> Reply {
    json(code, &serde_json::json!({"ok": false, "error": s}))
}

fn handle(app: &App, rq: &mut Request) -> Reply {
    let url = rq.url().to_string();
    let (path, qs) = url.split_once('?').unwrap_or((&url, ""));
    let q: HashMap<String, String> = qs.split('&').filter_map(|p| p.split_once('=')).map(|(k, v)| (unescape(k), unescape(v))).collect();
    let local = rq.remote_addr().is_some_and(|a| a.ip().to_canonical().is_loopback());
    if !local {
        let head = rq.headers().iter().find(|h| h.field.equiv("X-Key")).map(|h| h.value.to_string());
        if head.or_else(|| q.get("key").cloned()).as_deref() != Some(&app.cfg.key) {
            return fail(401, "열쇠가 맞지 않습니다. 주소 끝에 ?key=열쇠 를 붙이십시오");
        }
    }
    let num = |k: &str| q.get(k).and_then(|v| v.parse::<f64>().ok()).filter(|v| v.is_finite() && v.abs() < 1e5);
    let ask = Ask {
        tag: q.get("tag").map(|t| t.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').take(24).collect()).unwrap_or_default(),
        text: q.get("text").map(|t| t.chars().filter(|c| !c.is_control()).take(60).collect()).unwrap_or_default(),
        xy: num("x").zip(num("y")),
        grid: q.get("grid").map(|g| g != "0").unwrap_or(true),
    };
    let width = num("w").map_or(0, |w| w.clamp(0.0, 8000.0) as u32);
    match (rq.method().clone(), path) {
        (Method::Get, "/") => send(200, "text/html; charset=utf-8", UI.into()),
        (Method::Get, "/api/status") => {
            let last = app.last.lock().unwrap_or_else(|e| e.into_inner());
            let cams: Vec<_> = app.cfg.cameras.iter().map(|c| {
                let present = c.kind == Kind::Sim || c.device.exists();
                serde_json::json!({"name": c.name, "title": c.title, "kind": c.kind, "present": present, "last": last.get(&c.name)})
            }).collect();
            json(200, &serde_json::json!({"ok": true, "version": env!("CARGO_PKG_VERSION"), "time": now().iso, "cams": cams}))
        }
        (Method::Get, "/api/list") => {
            let root = app.cfg.dir.join("photos");
            let v: Vec<_> = app.photos().iter().rev().filter_map(|f| f.2.strip_prefix(&root).ok()).map(|p| format!("/photos/{}", p.display())).filter(|p| p.ends_with(".jpg") && !p.ends_with("_both.jpg")).take(40).collect();
            json(200, &serde_json::json!({"ok": true, "photos": v}))
        }
        (Method::Post, "/api/shot") => {
            let (ok, v) = app.shot(&ask);
            json(if ok { 200 } else { 503 }, &v)
        }
        (Method::Post, "/api/calib") => {
            let mut s = String::new();
            if rq.as_reader().take(100_000).read_to_string(&mut s).is_err() {
                return fail(400, "보낸 내용을 읽지 못했습니다");
            }
            app.set_calib(&s).map_or_else(|e| fail(400, &e), |v| json(200, &v))
        }
        (Method::Post, "/api/sim") => {
            if app.cfg.cameras.iter().any(|c| c.kind != Kind::Sim) {
                return fail(400, "모의 카메라일 때만 쓸 수 있습니다");
            }
            let mut p = app.pose.lock().unwrap_or_else(|e| e.into_inner());
            p.j1 = num("j1").unwrap_or(p.j1);
            p.j2 = num("j2").unwrap_or(p.j2);
            p.down = num("down").unwrap_or(p.down);
            p.u = num("u").unwrap_or(p.u);
            json(200, &serde_json::json!({"ok": true, "x": p.xy().0, "y": p.xy().1}))
        }
        (Method::Get, p) if p.starts_with("/snap/") => {
            let cams = p[6..].strip_suffix(".jpg").map(|n| app.group(n)).unwrap_or_default();
            if cams.is_empty() {
                return fail(404, "그런 카메라가 없습니다");
            }
            let (mut imgs, mut time, mut bad) = (vec![], String::new(), vec![]);
            for c in cams {
                let (o, img) = app.shoot(c, &ask);
                time = o.time;
                imgs.extend(img);
                bad.extend(o.error.map(|e| format!("{} 카메라: {e}", c.title)));
            }
            app.sweep();
            // 여러 대 가운데 하나라도 못 찍으면 반쪽 사진을 온전한 것처럼 주지 않는다.
            if !bad.is_empty() {
                return send(503, "text/plain; charset=utf-8", bad.join("\n").into_bytes());
            }
            let img = if imgs.len() == 1 { imgs.remove(0) } else { pic::sheet(&imgs) };
            send(200, "image/jpeg", pic::encode(&pic::fit(img, width), 85)).with_header(hdr("X-Shot-Time", &time))
        }
        (Method::Get, p) if p.starts_with("/photos/") => {
            let rel = &p[8..];
            let good = rel.split('/').count() == 2 && rel.ends_with(".jpg") && rel.split('/').all(|s| !s.is_empty() && !s.starts_with('.') && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c)));
            match good.then(|| fs::read(app.cfg.dir.join("photos").join(rel)).ok()).flatten() {
                Some(b) if width > 0 => pic::decode(&b).map_or_else(|e| fail(500, &e), |i| send(200, "image/jpeg", pic::encode(&pic::fit(i, width), 85))),
                Some(b) => send(200, "image/jpeg", b),
                None => fail(404, "사진이 없습니다"),
            }
        }
        _ => fail(404, "없는 주소입니다"),
    }
}

fn serve(cfg: Config) -> Result<(), String> {
    let app = Arc::new(App::new(cfg)?);
    let srv = Arc::new(Server::http(&app.cfg.listen).map_err(|e| format!("{} 를 열지 못했습니다: {e}", app.cfg.listen))?);
    println!("snapcam {} : http://{}/  사진 폴더 {}", env!("CARGO_PKG_VERSION"), app.cfg.listen, app.cfg.dir.display());
    let work: Vec<_> = (0..4).map(|_| {
        let (app, srv) = (app.clone(), srv.clone());
        std::thread::spawn(move || {
            while let Ok(mut rq) = srv.recv() {
                let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| handle(&app, &mut rq))).unwrap_or_else(|_| fail(500, "프로그램 안에서 오류가 났습니다"));
                let _ = rq.respond(r);
            }
        })
    }).collect();
    for w in work {
        let _ = w.join();
    }
    Err("서버가 멈췄습니다".into())
}

/// three: 위 2대(세로로 세워 왼쪽·오른쪽) + 옆 1대. two: 위 1대 + 옆 1대
fn sim_config(dir: PathBuf, two: bool) -> Config {
    let cam = |name: &str, title: &str, width: u32, height: u32, hfov: f64| CamCfg { name: name.into(), title: title.into(), kind: Kind::Sim, device: PathBuf::new(), width, height, warmup_ms: 0, focus: 0, rotate: 0, hfov };
    let mut cameras = if two { vec![cam("top", "위", 1280, 720, 48.8)] } else { vec![cam("top1", "위 왼쪽", 720, 1280, 28.6), cam("top2", "위 오른쪽", 720, 1280, 28.6)] };
    cameras.push(cam("side", "옆", 1280, 720, 48.8));
    Config { listen: d_listen(), key: String::new(), dir, keep_days: d_days(), keep_mb: 200, cameras }
}

fn read_config(p: &str) -> Result<Config, String> {
    let s = fs::read_to_string(p).map_err(|e| format!("설정 파일을 읽지 못했습니다: {e} ({p})"))?;
    toml::from_str(&s).map_err(|e| format!("설정 파일이 이상합니다 ({p}):\n{e}"))
}

/// 꽂힌 카메라를 찾아 설정 파일을 만든다. 이미 있으면 건드리지 않는다.
fn init(path: &str) -> Result<(), String> {
    let cams = v4l2::list();
    let mut s = format!("# snapcam 설정. 고친 뒤: sudo systemctl restart snapcam\nlisten = \"127.0.0.1:8790\"   # 이 기기 안에서만 연다. 밖에서는 제어 화면을 거쳐 본다\n# 같은 랜의 다른 기기에서 바로 보려면 listen 을 \"0.0.0.0:8790\" 으로, key 를 8자 이상으로 정한다\nkey = \"\"\ndir = \"/var/lib/snapcam\"\nkeep_days = 30\nkeep_mb = 2000\n");
    // 위 카메라는 세로로 세워 달므로 90도 돌린다. 방향이 거꾸로면 270 으로 바꾼다.
    let two = cams.len() < 3;
    let plan: &[(&str, &str, u32)] = if two { &[("top", "위", 0), ("side", "옆", 0)] } else { &[("top1", "위 왼쪽", 90), ("top2", "위 오른쪽", 90), ("side", "옆", 0)] };
    for (i, (name, title, rot)) in plan.iter().enumerate() {
        let dev = cams.get(i).map_or_else(|| format!("/dev/v4l/by-path/찾지-못함-{name}"), |c| c.0.display().to_string());
        s += &format!("\n[[camera]]\nname = \"{name}\"\ntitle = \"{title}\"\nkind = \"v4l2\"\ndevice = \"{dev}\"\nwidth = 1280\nheight = 720\nwarmup_ms = 1000   # 밝기가 자리 잡을 시간\nfocus = 0          # 초점 조절이 되는 카메라만: 0=먼 곳에 고정, -1=자동\nrotate = {rot}         # 사진 돌리기: 0, 90, 180, 270\n");
    }
    use std::os::unix::fs::OpenOptionsExt;
    let mut f = fs::OpenOptions::new().write(true).create_new(true).mode(0o640).open(path).map_err(|e| format!("설정 파일을 만들지 못했습니다: {e} ({path})"))?;
    f.write_all(s.as_bytes()).map_err(|e| e.to_string())?;
    println!("설정 파일을 만들었습니다: {path}\n찾은 카메라 {}대", cams.len());
    for c in cams {
        println!("  {}  {}", c.1, c.0.display());
    }
    Ok(())
}

fn run() -> Result<(), String> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let arg = |i: usize, d: &str| a.get(i).cloned().unwrap_or_else(|| d.into());
    match a.first().map(String::as_str) {
        Some("serve") => serve(read_config(&arg(1, "/etc/snapcam.toml"))?),
        Some("sim") => serve(sim_config(arg(1, "./snapcam_sim").into(), arg(2, "3") == "2")),
        Some("shot") => {
            let app = App::new(read_config(&arg(1, "/etc/snapcam.toml"))?)?;
            let (ok, v) = app.shot(&Ask { tag: "test".into(), grid: true, ..Default::default() });
            println!("{}", serde_json::to_string_pretty(&v).unwrap_or_default());
            if ok { Ok(()) } else { Err("찍지 못한 카메라가 있습니다".into()) }
        }
        Some("list") => {
            let v = v4l2::list();
            println!("카메라 {}대", v.len());
            for c in v {
                println!("  {}  {}", c.1, c.0.display());
            }
            Ok(())
        }
        Some("init") => init(&arg(1, "/etc/snapcam.toml")),
        _ => Err("쓰는 법\n  snapcam list            꽂힌 카메라 보기\n  snapcam init [설정]     설정 파일 만들기 (/etc/snapcam.toml)\n  snapcam shot [설정]     두 대로 한 번 찍어 보기\n  snapcam serve [설정]    서버로 켜기\n  snapcam sim [폴더] [2]  카메라 없이 모의 사진으로 켜기 (2 를 붙이면 위 1대 구성)".into()),
    }
}

fn main() {
    if let Err(e) = run() {
        eprintln!("{e}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grid_lands_on_the_simulated_table_lines() {
        // 모의 사진의 작업대 눈금으로 맞춘 뒤, 맞추는 데 쓰지 않은 점에서 확인한다.
        let v = sim::View::top(0.0, 300.0, 1500.0, 70.42);
        let at = |x: f64, y: f64| v.project([x, y, 0.0], 1920.0, 1080.0);
        let pts = [(-500.0, 0.0), (500.0, 0.0), (500.0, 500.0), (-500.0, 500.0)].iter().map(|&(x, y)| { let q = at(x, y); Point { px: q.0, py: q.1, x, y } }).collect();
        let h = Homography::fit(pts, (1920, 1080)).unwrap();
        let (a, b) = (h.to_px(200.0, 300.0), at(200.0, 300.0));
        assert!((a.0 - b.0).hypot(a.1 - b.1) < 0.05);
    }

    #[test]
    fn query_text_is_decoded() {
        assert_eq!(unescape("%EC%9C%84+a%2"), "위 a%2");
    }
}
