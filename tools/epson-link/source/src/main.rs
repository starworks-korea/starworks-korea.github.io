//! epson_link — 스타 CAD 크래프트에서 만든 로봇 동작을 실제 EPSON T6-B602S 로 보내는 통신·제어 프로그램.
//!
//! 통신: Epson "Remote Ethernet" (TCP/IP 글 명령). 보냄 `$명령,값…` + CRLF,
//!       받음 `#명령,값…`(성공) 또는 `!명령,오류번호`(실패).
//!       근거: Epson RC+ 8.0 User's Guide > Remote Control > Remote Ethernet (RC90·RC700·T·VT 용 명령표).
//! 입력: 스타 CAD 가 쓴 `<이름>.result.json` 안의 `robot program` 결과(SPEL+), 또는 SPEL+ 글 파일.
//!
//! 안전: 기본은 보내지 않고 보여 주기만 한다(--live 를 붙여야 보냄). 보낼 때는 항상 Power Low,
//!       속도 상한(Speed ≤ 30 %, SpeedS ≤ 100 mm/s), 동작 범위 검사, 상태 검사, 사람 확인을 거친다.
//!
//! 0.2.0 (2026-12-20): 실제 로봇 첫 시험에서 막힌 점을 넣음 — 제어기에서 읽은 동작 범위(J1 -42~222°),
//!       포장 자세(범위 밖)에서 범위 안으로 옮기기(recover), 모터 첫 켜기의 주 회로 충전 기다리기(4229 → 2599),
//!       정면 자세(home), 걸리는 시간으로 속도 정하기(--time), 제어기 오류 번호 설명, 멈춤($Abort, Ctrl+C),
//!       감시 전용 설정 알아보기, 연결 화면에 위치·동작 버튼.

use std::collections::HashMap;
use std::env;
use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{IpAddr, Ipv4Addr, Shutdown, SocketAddr, TcpListener, TcpStream, ToSocketAddrs};
use std::process::{Command, ExitCode};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, TryLockError};
use std::thread;
use std::time::{Duration, Instant};

use socket2::{Domain, Protocol, Socket, Type};

const VERSION: &str = env!("CARGO_PKG_VERSION");

/// 엡손 제어기인지 알아보는 확인용 포트: T6-B602S 실물에서 늘 열려 있음 (2026-12-20).
/// RC+ 8.2 가 실제로 접속하는 포트는 10001 (같은 날 확인), 5001 의 쓰임은 모름.
const RC_PORT: u16 = 5001;

// ───────────────────────── T6-B602S 제원 ─────────────────────────
// 아래 값은 2026-12-20 실제 제어기(T6-B602S, 펌웨어 7.5.59.0)에서 Range·Where 로 읽은 것.
const L1: f64 = 325.0; // 1번 팔 mm
const L2: f64 = 275.0; // 2번 팔 mm
/// 관절 단위 하나(°, 3번은 mm)에 해당하는 펄스 수.
const PPU: [f64; 4] = [1310720.0 / 360.0, 819200.0 / 360.0, 245760.0 / 200.0, 245760.0 / 360.0];
/// 동작 범위(펄스). 연결하면 제어기에서 다시 읽는다(JRange). J1 = -42~222°(정면 +Y 가 90°), J2 = ±150°, Z = -200~0, U = ±360°.
const RANGE_DEFAULT: [(i64, i64); 4] = [(-152918, 808278), (-341334, 341334), (-245760, 0), (-245760, 245760)];
const JNAME: [&str; 4] = ["J1 첫째 팔", "J2 둘째 팔", "J3 위아래(Z)", "J4 회전(U)"];
const JUNIT: [&str; 4] = ["°", "°", "mm", "°"];
/// 정면 자세: 두 팔을 정면(+Y)으로 곧게 펴고 Z 맨 위, 회전 0. (펄스 0 자세는 오른쪽 +X 를 향함.)
const FRONT_PLS: [i64; 4] = [327680, 0, 0, 0];
/// 포장 자세(상자에서 꺼낸 그대로, 2026-12-20 에 읽은 값). J1·J2 가 동작 범위 밖이다. 가짜 제어기가 씀.
const PACKING_PLS: [i64; 4] = [-161115, 352163, 4, 1];
/// recover: 범위 밖 관절을 범위 끝에서 이만큼 안쪽에 놓는다 (°, °, mm, °).
const RECOVER_MARGIN: [f64; 4] = [2.0, 2.0, 2.0, 2.0];
/// recover: 범위를 이보다 많이 벗어나 있으면 자동으로 옮기지 않는다 (원점 보정이 틀렸을 수 있음).
const RECOVER_LIMIT: [f64; 4] = [10.0, 10.0, 5.0, 10.0];
/// 저전력·PTP, 속도 1 % 일 때 J1·J2 빠르기 °/s. 2026-12-20 에 두 번 잰 값(±10 %):
/// J1 23.5°·J2 26.6° 가 1 % 에서 약 9초, J1 106.9°·J2 121.1° 가 4 % 에서 약 10초.
const RATE_PER_PCT: [f64; 2] = [2.6, 2.95];

// 실제 로봇 첫 시험용 상한 (스타 CAD 안전 규칙: 100 mm/s 이하, 10~30 %)
const SPEED_CAP: f64 = 30.0; // % (Go, PTP)
const SPEEDS_CAP: f64 = 100.0; // mm/s (Move, 직선)

fn to_unit(j: usize, pls: i64) -> f64 {
    pls as f64 / PPU[j]
}

fn to_pls(j: usize, v: f64) -> i64 {
    (v * PPU[j]).round() as i64
}

/// 관절 값 → 팔 끝 위치 (X, Y, Z, U).
fn fk(j: &[f64; 4]) -> [f64; 4] {
    let a = j[0].to_radians();
    let b = (j[0] + j[1]).to_radians();
    [L1 * a.cos() + L2 * b.cos(), L1 * a.sin() + L2 * b.sin(), j[2], j[0] + j[1] + j[3]]
}

#[derive(Clone, Debug)]
struct Robot {
    range: [(i64, i64); 4],
    from_controller: bool,
}

impl Default for Robot {
    fn default() -> Self {
        Robot { range: RANGE_DEFAULT, from_controller: false }
    }
}

impl Robot {
    fn lo(&self, j: usize) -> f64 {
        to_unit(j, self.range[j].0)
    }

    fn hi(&self, j: usize) -> f64 {
        to_unit(j, self.range[j].1)
    }

    fn check_pls(&self, p: &[i64; 4]) -> Result<(), String> {
        for j in 0..4 {
            if p[j] < self.range[j].0 || p[j] > self.range[j].1 {
                return Err(format!(
                    "{} 목표 {:.2}{} 가 동작 범위 {:.1}~{:.1}{} 밖입니다.",
                    JNAME[j],
                    to_unit(j, p[j]),
                    JUNIT[j],
                    self.lo(j),
                    self.hi(j),
                    JUNIT[j]
                ));
            }
        }
        Ok(())
    }
}

/// 로봇의 지금 자세 (관절 펄스).
#[derive(Clone, Debug, PartialEq)]
struct Pose {
    pls: [i64; 4],
}

impl Pose {
    fn joint(&self) -> [f64; 4] {
        [to_unit(0, self.pls[0]), to_unit(1, self.pls[1]), to_unit(2, self.pls[2]), to_unit(3, self.pls[3])]
    }

    fn world(&self) -> [f64; 4] {
        fk(&self.joint())
    }

    /// 범위를 벗어난 양 (°, 3번은 mm). 0 = 범위 안, − = 아래쪽 끝 밖, + = 위쪽 끝 밖.
    fn excess(&self, rb: &Robot) -> [f64; 4] {
        let mut e = [0.0; 4];
        for j in 0..4 {
            if self.pls[j] < rb.range[j].0 {
                e[j] = to_unit(j, self.pls[j] - rb.range[j].0);
            } else if self.pls[j] > rb.range[j].1 {
                e[j] = to_unit(j, self.pls[j] - rb.range[j].1);
            }
        }
        e
    }

    fn in_range(&self, rb: &Robot) -> bool {
        self.excess(rb).iter().all(|v| *v == 0.0)
    }

    fn line(&self) -> String {
        let j = self.joint();
        let w = self.world();
        format!(
            "J1 {:.2}° J2 {:.2}° Z {:.2} mm U {:.2}° (팔 끝 X {:.1} Y {:.1} mm)",
            j[0], j[1], j[2], j[3], w[0], w[1]
        )
    }

    fn show(&self, rb: &Robot) -> Vec<String> {
        let j = self.joint();
        let e = self.excess(rb);
        let mut v = Vec::new();
        for k in 0..4 {
            let mark = if e[k] == 0.0 {
                "범위 안".to_string()
            } else {
                format!("✗ 범위 밖 ({:+.3}{})", e[k], JUNIT[k])
            };
            v.push(format!(
                "{:<14} {:>9.3}{:<3} {:>8} 펄스   범위 {:.1} ~ {:.1}{}   {}",
                JNAME[k],
                j[k],
                JUNIT[k],
                self.pls[k],
                rb.lo(k),
                rb.hi(k),
                JUNIT[k],
                mark
            ));
        }
        let w = self.world();
        v.push(format!("팔 끝          X {:.3}  Y {:.3}  Z {:.3} mm  U {:.3}°", w[0], w[1], w[2], w[3]));
        v
    }
}

/// 범위 밖 관절만 범위 안쪽으로 옮긴 목표. 모두 안이면 None.
fn plan_recover(p: &Pose, rb: &Robot) -> Result<Option<[i64; 4]>, String> {
    let e = p.excess(rb);
    let mut t = p.pls;
    let mut changed = false;
    for j in 0..4 {
        if e[j] == 0.0 {
            continue;
        }
        if e[j].abs() > RECOVER_LIMIT[j] {
            return Err(format!(
                "{} 이 동작 범위를 {:.1}{} 나 벗어나 있습니다 (자동 복구 한도 {}{}). 원점 보정(캘리브레이션)이 틀렸을 수 있어 자동으로 옮기지 않습니다. 모터를 끈 채 손으로 옮기거나 RC+ 에서 확인하십시오.",
                JNAME[j],
                e[j].abs(),
                JUNIT[j],
                RECOVER_LIMIT[j],
                JUNIT[j]
            ));
        }
        // 아주 조금(0.1 미만) 넘은 것은 범위 끝에 맞추고, 그보다 크면 여유를 두고 안쪽에 놓는다.
        let margin = if e[j].abs() < 0.1 { 0 } else { to_pls(j, RECOVER_MARGIN[j]) };
        t[j] = if e[j] < 0.0 { rb.range[j].0 + margin } else { rb.range[j].1 - margin };
        changed = true;
    }
    Ok(if changed { Some(t) } else { None })
}

/// 걸리는 시간으로 속도(%)를 정한다. (속도 %, 예상 시간 s). 시간 예상은 J1·J2 만으로 한다.
fn plan_speed(from: &[f64; 4], to: &[f64; 4], want: Option<f64>, default_speed: f64) -> (f64, f64) {
    let base = ((to[0] - from[0]).abs() / RATE_PER_PCT[0]).max((to[1] - from[1]).abs() / RATE_PER_PCT[1]);
    let speed = match want {
        Some(t) if t > 0.0 && base > 0.0 => (base / t).round().clamp(1.0, SPEED_CAP),
        _ => default_speed.round().clamp(1.0, SPEED_CAP),
    };
    (speed, base / speed)
}

/// 글 안의 숫자를 모두 꺼낸다 (제어기 응답 형식이 조금 달라도 읽히게).
fn nums(s: &str) -> Vec<f64> {
    s.split(|c: char| !(c.is_ascii_digit() || c == '.' || c == '-' || c == '+' || c == 'e' || c == 'E'))
        .filter_map(|t| t.parse::<f64>().ok())
        .collect()
}

// ───────────────────────── 설정 ─────────────────────────
#[derive(Clone, Debug)]
struct Opts {
    ip: String,
    port: u16,
    password: String,
    speed: f64,   // %
    speeds: f64,  // mm/s
    timeout: u64, // s (동작 하나가 끝나기를 기다리는 시간)
    live: bool,
    yes: bool,
    robot: u32,
    bind: Option<String>, // PC 쪽 보내는 랜 주소 ("auto" = 제어기와 같은 대역에서 고름)
    ui_host: String,      // 연결 화면을 여는 주소
    ui_port: u16,
    listen: String, // relay 가 기다리는 주소
    no_open: bool,
    time: Option<f64>,       // 이동에 걸릴 시간 s
    errfile: Option<String>, // RC+ 오류 글 파일 (ErrmsgE.txt)
    charge_wait: u64,        // 주 회로 충전을 기다리는 한도 s
    scenario: String,        // sim: packing | ready | estop | monitor
    cad_frame: bool,           // run: 스타 CAD 좌표(정면 +X)로 쓴 프로그램을 제어기 좌표로 90° 돌려 보냄
    robot_frame: bool,         // run: 프로그램이 이미 제어기 좌표(정면 +Y)임
    helper_port: u16,          // helper: 스타 CAD 가 부르는 포트
    allow_origin: Vec<String>, // helper: 요청을 받을 페이지 주소(Origin)
    sim_fast: f64,           // sim: 동작 시간을 이 배수만큼 줄임
    sim_charge: u64,         // sim: 충전 시간 s
    sim_idle: u64,           // sim: 이 시간(s) 동안 명령이 없으면 로그인을 끊고 오류 1504 (실제 제어기는 60초)
    motor_off: bool,         // run·circle: 끝나면 모터를 끔
    center: Option<String>,  // circle: 원 중심 x,y,z (제어기 좌표 mm)
    dia: f64,                // circle: 지름 mm
    drv_out: u32,            // driver: 정회전 명령 출력 비트 (핸드 I/O 12~15)
    drv_stop: u32,           // driver: 멈춤 신호 입력 비트
    drv_max: f64,            // driver: 출력을 켜 두는 가장 긴 시간 s
}

impl Default for Opts {
    fn default() -> Self {
        Opts {
            ip: "192.168.0.1".into(), // Epson 제어기 출고 기본 주소
            port: 5000,               // Remote Ethernet 기본 포트
            password: String::new(),
            speed: 10.0,
            speeds: 100.0,
            timeout: 120,
            live: false,
            yes: false,
            robot: 1,
            bind: None,
            ui_host: "127.0.0.1".into(),
            ui_port: 8765,
            listen: "127.0.0.1:10001".into(),
            no_open: false,
            time: None,
            errfile: None,
            charge_wait: 240,
            scenario: "packing".into(),
            sim_fast: 10.0,
            sim_charge: 6,
            sim_idle: 60,
            cad_frame: false,
            robot_frame: false,
            helper_port: 8770,
            allow_origin: Vec::new(),
            motor_off: false,
            center: None,
            dia: 100.0,
            drv_out: 12,
            drv_stop: 18,
            drv_max: 5.0,
        }
    }
}

// ───────────────────────── 제어기 오류·경고 번호 ─────────────────────────

static ERRMSG: OnceLock<HashMap<u32, String>> = OnceLock::new();

/// RC+ 가 깔린 PC 에서는 RC+ 의 오류 글 파일(ErrmsgE.txt, `번호: 글`)을 읽어 원문도 보여 준다.
fn errfile_load(o: &Opts) {
    let path = o.errfile.clone().or_else(|| env::var("EPSON_ERRMSG").ok());
    let mut map = HashMap::new();
    if let Some(p) = path {
        match fs::read(&p) {
            Ok(bytes) => {
                for line in String::from_utf8_lossy(&bytes).lines() {
                    if let Some(i) = line.find(':') {
                        if let Ok(n) = line[..i].trim().parse::<u32>() {
                            map.entry(n).or_insert_with(|| line[i + 1..].trim().to_string());
                        }
                    }
                }
            }
            Err(e) => eprintln!("  (오류 글 파일을 읽지 못함: {} — {})", p, e),
        }
    }
    let _ = ERRMSG.set(map);
}

/// 오늘까지 실제로 만난 번호의 뜻과 할 일. 나머지는 번호대만 알려 준다.
fn code_note(n: u32) -> &'static str {
    match n {
        0 => "",
        423 => "볼 스크류 스플라인 그리스 알람. 정비 알림이며 동작은 됩니다. 그리스를 바른 뒤 RC+ [Tools]-[Controller]-[Maintenance] 에서 지웁니다.",
        502 => "메모리가 초기화됨. 처음 켰을 때 나오면 제어기를 한 번 다시 시작하면 됩니다.",
        1502 | 1503 => "제어 장치와 제어기의 통신이 끊긴 기록. 리셋으로 지워집니다.",
        1504 => "Remote Ethernet 연결이 로그아웃 없이 끊긴 기록 (프로그램이 중간에 닫혔거나 60초 동안 명령이 없었음). 리셋으로 지워지며, 이 프로그램은 움직이기 전에 알아서 지웁니다.",
        2228 => "제어기에 홈 위치가 정해져 있지 않음(HomeSet 안 함). 이 프로그램의 home 은 제어기 홈을 쓰지 않으므로 그대로 두어도 됩니다.",
        2559 | 4023 | 4031 => "모터가 꺼져 있어 실행할 수 없음. 모터를 먼저 켜십시오.",
        2599 => "주 회로 충전 시간이 지남. 리셋한 뒤 모터를 다시 켜면 됩니다 (이 프로그램이 알아서 합니다).",
        4001 => "팔이 동작 범위 끝에 닿음. 지금 자세나 목표가 동작 범위 밖입니다. 상자에서 막 꺼낸 포장 자세라면 recover(범위 안으로)를 먼저 하십시오.",
        4002 => "값이 허용 범위 밖.",
        4007 => "목표나 지나가는 점이 동작 영역 밖.",
        4229 => "주 회로 충전 중. 오래 켜지 않은 로봇은 모터를 처음 켤 때 약 2분 걸립니다 (이 프로그램이 기다립니다).",
        9001 => "비상정지 회로 이상. 이중 입력 가운데 하나가 끊겼습니다. EMERGENCY 커넥터 배선을 확인하십시오.",
        1..=499 => "알림 (동작은 됩니다).",
        500..=999 => "경고 (동작은 됩니다).",
        1000..=2999 => "제어기 쪽 오류.",
        3000..=3999 => "명령 글(SPEL+) 문법 오류.",
        4000..=4999 => "동작(모션) 오류.",
        5000..=5999 => "서보(모터 구동) 오류.",
        _ => "설명을 넣어 두지 않은 번호.",
    }
}

fn code_explain(code: &str) -> String {
    let n: u32 = code.trim().parse().unwrap_or(0);
    if n == 0 {
        return String::new();
    }
    let mut s = format!("번호 {:04}: {}", n, code_note(n));
    if let Some(orig) = ERRMSG.get().and_then(|m| m.get(&n)) {
        s.push_str(&format!(" [RC+ 원문: {}]", orig));
    }
    s
}

// ───────────────────────── 동작 한 줄 ─────────────────────────
#[derive(Clone, Copy, Debug, PartialEq)]
enum Kind {
    Go,   // PTP (관절 보간)
    Move, // 직선
    Arc3, // 원호: 지금 자리 → via → 끝점 (SPEL+ Arc3, 속도는 SpeedS)
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Hand {
    Righty,
    Lefty,
}

#[derive(Clone, Debug)]
struct Motion {
    kind: Kind,
    x: f64,
    y: f64,
    z: f64,
    u: f64,
    hand: Hand,
    note: String,
    via: Option<[f64; 4]>, // Arc3 의 지나는 점 (x, y, z, u)
}

impl Motion {
    fn spel(&self) -> String {
        if let (Kind::Arc3, Some(v)) = (self.kind, self.via) {
            // 원호는 팔 자세를 바꿀 수 없으므로 /R·/L 을 붙이지 않는다 (지금 팔 자세 그대로).
            return format!(
                "Arc3 XY({:.3}, {:.3}, {:.3}, {:.3}), XY({:.3}, {:.3}, {:.3}, {:.3})",
                v[0], v[1], v[2], v[3], self.x, self.y, self.z, self.u
            );
        }
        format!(
            "{} XY({:.3}, {:.3}, {:.3}, {:.3}) {}",
            match self.kind {
                Kind::Go => "Go",
                Kind::Move | Kind::Arc3 => "Move",
            },
            self.x,
            self.y,
            self.z,
            self.u,
            match self.hand {
                Hand::Righty => "/R",
                Hand::Lefty => "/L",
            }
        )
    }

    /// 동작 범위 검사. 좋으면 관절 값 [J1°, J2°, Z mm, J4°], 나쁘면 이유.
    /// J1 은 제어기 기준(오른쪽 +X 가 0°, 정면 +Y 가 90°)이고 범위는 -42~222° 이다.
    fn check(&self, rb: &Robot) -> Result<[f64; 4], String> {
        if !(self.x.is_finite() && self.y.is_finite() && self.z.is_finite() && self.u.is_finite()) {
            return Err("숫자가 아닌 좌표".into());
        }
        if self.z < rb.lo(2) - 1e-6 || self.z > rb.hi(2) + 1e-6 {
            return Err(format!("Z {:.3} 이 범위 {:.0}~{:.0} mm 밖", self.z, rb.lo(2), rb.hi(2)));
        }
        let r2 = self.x * self.x + self.y * self.y;
        let c2 = (r2 - L1 * L1 - L2 * L2) / (2.0 * L1 * L2);
        if c2 > 1.0 + 1e-9 {
            return Err(format!("거리 {:.1} mm 가 도달 거리 {} mm 를 넘음", r2.sqrt(), L1 + L2));
        }
        let c2 = c2.clamp(-1.0, 1.0);
        let mut j2 = c2.acos();
        if self.hand == Hand::Lefty {
            j2 = -j2;
        }
        let j1 = self.y.atan2(self.x) - (L2 * j2.sin()).atan2(L1 + L2 * j2.cos());
        let (lo1, hi1) = (rb.lo(0), rb.hi(0));
        let mut j1d = j1.to_degrees();
        while j1d < lo1 - 1e-6 {
            j1d += 360.0;
        }
        while j1d > hi1 + 1e-6 && j1d - 360.0 >= lo1 - 1e-6 {
            j1d -= 360.0;
        }
        let j2d = j2.to_degrees();
        if j2d < rb.lo(1) - 1e-6 || j2d > rb.hi(1) + 1e-6 {
            return Err(format!(
                "J2 {:.1}° 가 범위 {:.0}~{:.0}° 밖 (너무 안쪽, 거리 {:.1} mm)",
                j2d,
                rb.lo(1),
                rb.hi(1),
                r2.sqrt()
            ));
        }
        if j1d > hi1 + 1e-6 {
            return Err(format!("J1 {:.1}° 가 범위 {:.0}~{:.0}° 밖 (로봇 뒤쪽이라 이 팔 자세로는 못 감)", j1d, lo1, hi1));
        }
        let mut j4 = self.u - j1d - j2d;
        while j4 > 180.0 {
            j4 -= 360.0;
        }
        while j4 < -180.0 {
            j4 += 360.0;
        }
        if j4 < rb.lo(3) - 1e-6 || j4 > rb.hi(3) + 1e-6 {
            return Err(format!("U {:.3} 이 회전 범위 밖", self.u));
        }
        Ok([j1d, j2d, self.z, j4])
    }
}

// ───────────────────────── 입력 읽기 ─────────────────────────

/// JSON 문자열 하나를 푼다. `s` 는 여는 따옴표 바로 다음부터. (푼 글, 닫는 따옴표 다음 위치)
fn json_unescape(s: &str) -> Option<(String, usize)> {
    let mut out = String::new();
    let mut it = s.char_indices();
    while let Some((i, c)) = it.next() {
        match c {
            '"' => return Some((out, i + 1)),
            '\\' => {
                let (_, e) = it.next()?;
                match e {
                    'n' => out.push('\n'),
                    't' => out.push('\t'),
                    'r' => out.push('\r'),
                    'b' => out.push('\u{8}'),
                    'f' => out.push('\u{c}'),
                    'u' => {
                        let mut v: u32 = 0;
                        for _ in 0..4 {
                            let (_, h) = it.next()?;
                            v = v * 16 + h.to_digit(16)?;
                        }
                        out.push(char::from_u32(v).unwrap_or('?'));
                    }
                    other => out.push(other), // \" \\ \/
                }
            }
            _ => out.push(c),
        }
    }
    None
}

/// result.json 에서 `"src": "robot program"` 줄의 `"msg"` 를 꺼낸다 (마지막 것).
fn program_from_result_json(text: &str) -> Result<String, String> {
    let mut found: Option<String> = None;
    let mut pos = 0usize;
    while let Some(k) = text[pos..].find("\"src\"") {
        let at = pos + k + 5;
        let rest = &text[at..];
        let Some(q) = rest.find('"') else { break };
        let Some((src, used)) = json_unescape(&rest[q + 1..]) else { break };
        let after = at + q + 1 + used;
        pos = after;
        if src.trim() != "robot program" {
            continue;
        }
        // 같은 항목 안의 msg (다음 "src" 가 나오기 전)
        let tail = &text[after..];
        let end = tail.find("\"src\"").unwrap_or(tail.len());
        let block = &tail[..end];
        if let Some(m) = block.find("\"msg\"") {
            let r = &block[m + 5..];
            if let Some(q2) = r.find('"') {
                if let Some((msg, _)) = json_unescape(&r[q2 + 1..]) {
                    found = Some(msg);
                }
            }
        }
    }
    found.ok_or_else(|| {
        "result.json 안에 `robot program` 결과가 없습니다. .swcad 파일 끝에 `robot program` 줄을 넣고 저장하십시오.".to_string()
    })
}

/// `XY(a, b, c, d)` 안의 숫자 4개.
fn parse_xy(s: &str) -> Result<([f64; 4], &str), String> {
    let up = s.to_ascii_uppercase();
    let a = up.find("XY(").ok_or("XY( … ) 가 없음")?;
    let b = s[a..].find(')').ok_or("닫는 괄호가 없음")? + a;
    let inner = &s[a + 3..b];
    let nums: Vec<&str> = inner.split(',').map(|t| t.trim()).collect();
    if nums.len() != 4 {
        return Err(format!("XY 값이 4개가 아님 ({}개)", nums.len()));
    }
    let mut v = [0.0f64; 4];
    for (i, t) in nums.iter().enumerate() {
        v[i] = t.parse::<f64>().map_err(|_| format!("숫자가 아님: {}", t))?;
    }
    Ok((v, &s[b + 1..]))
}

/// SPEL+ 글 → 동작 목록. 속도·모터 줄은 버리고(이 프로그램이 안전한 값으로 다시 보냄),
/// 모르는 줄이 있으면 보내지 않고 멈춘다.
fn parse_spel(text: &str) -> Result<Vec<Motion>, String> {
    let mut out = Vec::new();
    for (n, raw) in text.lines().enumerate() {
        let (code, note) = match raw.find('\'') {
            Some(i) => (&raw[..i], raw[i + 1..].trim().to_string()),
            None => (raw, String::new()),
        };
        let code = code.trim();
        if code.is_empty() || code.starts_with('#') {
            continue;
        }
        let low = code.to_ascii_lowercase();
        let first = low.split_whitespace().next().unwrap_or("");
        match first {
            "function" | "fend" | "motor" | "power" | "speed" | "accel" | "speeds" | "accels" => continue,
            "go" | "move" => {
                let kind = if first == "go" { Kind::Go } else { Kind::Move };
                let (v, rest) = parse_xy(code).map_err(|e| format!("{}번째 줄: {} — {}", n + 1, e, code))?;
                let rest = rest.trim().to_ascii_uppercase();
                let hand = match rest.as_str() {
                    "" | "/R" => Hand::Righty,
                    "/L" => Hand::Lefty,
                    other => return Err(format!("{}번째 줄: 모르는 꼬리말 `{}` — {}", n + 1, other, code)),
                };
                out.push(Motion { kind, x: v[0], y: v[1], z: v[2], u: v[3], hand, note, via: None });
            }
            "arc" | "arc3" => {
                // 스타 CAD: `Arc XY(경유) /R, XY(끝) /R [CP]` (반원 조각). 경유점·끝점만 쓰고 /R·/L·CP 는 버린다.
                // 보낼 때는 Arc3(3차원 원호)로, CP 없이 조각마다 끝까지 간다 (반원 끝에서 잠깐 섬).
                let (a, rest) = parse_xy(code).map_err(|e| format!("{}번째 줄: {} — {}", n + 1, e, code))?;
                let (b, rest2) = parse_xy(rest).map_err(|e| format!("{}번째 줄: 끝점 — {} — {}", n + 1, e, code))?;
                let tail = rest2.trim().to_ascii_uppercase().replace("/R", "").replace("/L", "").replace("CP", "");
                if !tail.trim().is_empty() {
                    return Err(format!("{}번째 줄: 모르는 꼬리말 `{}` — {}", n + 1, tail.trim(), code));
                }
                let hand = if code.to_ascii_uppercase().contains("/L") { Hand::Lefty } else { Hand::Righty };
                out.push(Motion { kind: Kind::Arc3, x: b[0], y: b[1], z: b[2], u: b[3], hand, note, via: Some(a) });
            }
            _ => {
                return Err(format!(
                    "{}번째 줄: 이 프로그램이 보내지 않는 명령입니다 (Go·Move·Arc·Arc3 만 보냄) — {}",
                    n + 1,
                    code
                ))
            }
        }
    }
    if out.is_empty() {
        return Err("보낼 동작(Go·Move)이 없습니다.".into());
    }
    if out[0].kind == Kind::Arc3 {
        return Err("첫 동작이 원호입니다. 원호 앞에 시작점(Go·Move)이 있어야 합니다.".into());
    }
    Ok(out)
}

/// 원호(시작 p0 → 경유 via → 끝 p1)를 XY 평면 원으로 보고 n 조각으로 나눈 점들 (Z·U 는 각도에 비례).
/// 세 점이 한 줄 위면 Err.
fn arc_points(p0: [f64; 4], via: [f64; 4], p1: [f64; 4], n: usize) -> Result<Vec<[f64; 4]>, String> {
    let (ax, ay, bx, by, cx, cy) = (p0[0], p0[1], via[0], via[1], p1[0], p1[1]);
    let d = 2.0 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if d.abs() < 1e-9 {
        return Err("원호의 세 점이 한 줄 위에 있습니다".into());
    }
    let s = |x: f64, y: f64| x * x + y * y;
    let ox = (s(ax, ay) * (by - cy) + s(bx, by) * (cy - ay) + s(cx, cy) * (ay - by)) / d;
    let oy = (s(ax, ay) * (cx - bx) + s(bx, by) * (ax - cx) + s(cx, cy) * (bx - ax)) / d;
    let r = (ax - ox).hypot(ay - oy);
    let ang = |x: f64, y: f64| (y - oy).atan2(x - ox);
    let (t0, tv, t1) = (ang(ax, ay), ang(bx, by), ang(cx, cy));
    let tau = std::f64::consts::TAU;
    let ccw = |a: f64, b: f64| (b - a).rem_euclid(tau);
    // 시작에서 끝까지 반시계로 갈 때 경유점을 지나면 반시계, 아니면 시계
    let sweep = if ccw(t0, tv) <= ccw(t0, t1) { ccw(t0, t1) } else { -ccw(t1, t0) };
    let mut v = Vec::new();
    for i in 1..=n {
        let f = i as f64 / n as f64;
        let t = t0 + sweep * f;
        v.push([ox + r * t.cos(), oy + r * t.sin(), p0[2] + (p1[2] - p0[2]) * f, p0[3] + (p1[3] - p0[3]) * f]);
    }
    Ok(v)
}

fn load_motions(path: &str) -> Result<Vec<Motion>, String> {
    let bytes = fs::read(path).map_err(|e| format!("파일을 읽지 못함: {} ({})", path, e))?;
    let text = String::from_utf8_lossy(&bytes);
    let text = text.trim_start_matches('\u{feff}');
    let spel = if path.to_ascii_lowercase().ends_with(".json") {
        if !text.contains("\"status\": \"done\"") && !text.contains("\"status\":\"done\"") {
            return Err("result.json 이 아직 끝난 결과(status done)가 아닙니다. 잠시 뒤 다시 하십시오.".into());
        }
        program_from_result_json(text)?
    } else {
        text.to_string()
    };
    parse_spel(&spel)
}

/// 모든 동작을 검사하고 표로 보여 준다. 하나라도 나쁘면 Err.
fn check_all(ms: &[Motion], rb: &Robot) -> Result<(), String> {
    let mut bad = 0;
    for (i, m) in ms.iter().enumerate() {
        // 원호는 끝점만이 아니라 지나는 자리 36곳도 검사하고, 팔 자세(Righty·Lefty)가 바뀌지 않는지 본다.
        if let (Kind::Arc3, Some(via), Some(prev)) = (m.kind, m.via, i.checked_sub(1).map(|k| &ms[k])) {
            let p0 = [prev.x, prev.y, prev.z, prev.u];
            let pts = match arc_points(p0, via, [m.x, m.y, m.z, m.u], 36) {
                Ok(p) => p,
                Err(e) => {
                    bad += 1;
                    println!("  P{:<2} {:<52} ✗ {}", i + 1, m.spel(), e);
                    continue;
                }
            };
            let mut why = None;
            for q in pts.iter().chain(std::iter::once(&via)) {
                let t = Motion { kind: Kind::Move, x: q[0], y: q[1], z: q[2], u: q[3], hand: prev.hand, note: String::new(), via: None };
                if let Err(e) = t.check(rb) {
                    why = Some(format!("원호 중간 ({:.1}, {:.1}, {:.1}): {}", q[0], q[1], q[2], e));
                    break;
                }
            }
            if let Some(e) = why {
                bad += 1;
                println!("  P{:<2} {:<52} ✗ {}", i + 1, m.spel(), e);
                continue;
            }
        }
        match m.check(rb) {
            Ok(j) => println!("  P{:<2} {:<52} J1 {:>7.1}°  J2 {:>7.1}°  {}", i + 1, m.spel(), j[0], j[1], m.note),
            Err(e) => {
                bad += 1;
                println!("  P{:<2} {:<52} ✗ {}", i + 1, m.spel(), e);
            }
        }
    }
    if bad > 0 {
        Err(format!("동작 범위를 벗어난 점이 {}개 있어 보내지 않습니다.", bad))
    } else {
        Ok(())
    }
}

// ───────────────────────── 보내는 랜 고르기 ─────────────────────────
// PC 에 같은 대역 주소가 둘(예: Wi-Fi 와 유선 랜이 모두 192.168.0.x) 있으면 운영체제는
// 제어기로 가는 글을 엉뚱한 랜(공유기 쪽)으로 보낼 수 있다. 보내는 주소를 묶어(bind) 유선 랜으로 나가게 한다.

fn tcp_connect(addr: SocketAddr, bind: Option<IpAddr>, timeout: Duration) -> io::Result<TcpStream> {
    match bind {
        None => TcpStream::connect_timeout(&addr, timeout),
        Some(ip) => {
            let s = Socket::new(Domain::for_address(addr), Type::STREAM, Some(Protocol::TCP))?;
            s.bind(&SocketAddr::new(ip, 0).into())?;
            s.connect_timeout(&addr.into(), timeout)?;
            Ok(s.into())
        }
    }
}

/// 이 PC 의 IPv4 주소들 (Windows: ipconfig, Linux: hostname -I).
fn local_ipv4s() -> Vec<Ipv4Addr> {
    let mut v: Vec<Ipv4Addr> = Vec::new();
    let out = if cfg!(windows) { Command::new("ipconfig").output() } else { Command::new("hostname").arg("-I").output() };
    let Ok(out) = out else { return v };
    let text = String::from_utf8_lossy(&out.stdout);
    for line in text.lines() {
        if cfg!(windows) && !line.contains("IPv4") {
            continue;
        }
        for tok in line.split(|c: char| !(c.is_ascii_digit() || c == '.')) {
            if let Ok(ip) = tok.parse::<Ipv4Addr>() {
                if !ip.is_loopback() && !ip.is_unspecified() && !v.contains(&ip) {
                    v.push(ip);
                }
            }
        }
    }
    v
}

/// 제어기와 앞 세 자리가 같은 PC 주소들.
fn same_net(locals: &[Ipv4Addr], target: Ipv4Addr) -> Vec<Ipv4Addr> {
    locals.iter().copied().filter(|l| l.octets()[..3] == target.octets()[..3]).collect()
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Probe {
    Open,
    Refused,
    Timeout,
    Other,
}

fn probe(addr: SocketAddr, bind: Option<IpAddr>, ms: u64) -> (Probe, String) {
    match tcp_connect(addr, bind, Duration::from_millis(ms)) {
        Ok(_) => (Probe::Open, "열림".into()),
        Err(e) => match e.kind() {
            io::ErrorKind::ConnectionRefused => (Probe::Refused, "닫힘".into()),
            io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock => (Probe::Timeout, "응답 없음".into()),
            _ => (Probe::Other, format!("실패({})", e)),
        },
    }
}

fn resolve(o: &Opts) -> Result<SocketAddr, String> {
    (o.ip.as_str(), o.port)
        .to_socket_addrs()
        .map_err(|e| format!("주소가 틀림 {}:{} ({})", o.ip, o.port, e))?
        .next()
        .ok_or_else(|| "주소를 풀지 못함".to_string())
}

/// --bind 값을 실제 보내는 주소로. None = 운영체제에 맡김.
fn pick_bind(o: &Opts, addr: SocketAddr) -> Result<Option<IpAddr>, String> {
    match o.bind.as_deref() {
        None | Some("") => Ok(None),
        Some("auto") => {
            let IpAddr::V4(t) = addr.ip() else { return Ok(None) };
            if t.is_loopback() {
                return Ok(None);
            }
            let cands = same_net(&local_ipv4s(), t);
            if cands.len() <= 1 {
                return Ok(cands.first().map(|i| IpAddr::V4(*i)));
            }
            for c in &cands {
                if probe(addr, Some(IpAddr::V4(*c)), 1500).0 == Probe::Open {
                    return Ok(Some(IpAddr::V4(*c)));
                }
            }
            Ok(None)
        }
        Some(s) => s.parse::<IpAddr>().map(Some).map_err(|_| format!("--bind 주소가 틀림: {}", s)),
    }
}

// ───────────────────────── 제어기 상태 ─────────────────────────

#[derive(Debug, Clone, Default)]
struct Status {
    test: bool,
    teach: bool,
    auto: bool,
    warning: bool,
    serror: bool,
    safeguard: bool,
    estop: bool,
    error: bool,
    paused: bool,
    running: bool,
    ready: bool,
    code: String,
}

impl Status {
    fn bits(&self) -> [bool; 11] {
        [self.test, self.teach, self.auto, self.warning, self.serror, self.safeguard, self.estop, self.error, self.paused, self.running, self.ready]
    }

    fn code_num(&self) -> u32 {
        self.code.trim().parse().unwrap_or(0)
    }

    fn text(&self) -> String {
        let mut on = Vec::new();
        for (f, n) in [
            (self.test, "Test"),
            (self.teach, "Teach"),
            (self.auto, "Auto"),
            (self.warning, "Warning(경고)"),
            (self.serror, "SError(심각한 오류)"),
            (self.safeguard, "Safeguard(안전문 열림)"),
            (self.estop, "EStop(비상정지)"),
            (self.error, "Error(오류)"),
            (self.paused, "Paused"),
            (self.running, "Running"),
            (self.ready, "Ready"),
        ] {
            if f {
                on.push(n);
            }
        }
        format!("{} · 오류/경고 번호 {}", if on.is_empty() { "(켜진 것 없음)".to_string() } else { on.join(", ") }, self.code)
    }

    /// 동작 명령($Execute, $SetMotorsOn)을 받지 못하는 까닭들. 비어 있으면 받을 수 있다.
    fn blockers(&self) -> Vec<String> {
        let mut why = Vec::new();
        if self.estop {
            why.push("비상정지 상태입니다. 버튼을 누르지 않았어도 제어기 뒤 EMERGENCY 커넥터나 TP 포트(펜던트 또는 바이패스 플러그)가 비어 있으면 켜집니다. 둘 다 꽂혀 있는지 보십시오.".to_string());
        }
        if self.safeguard {
            why.push("안전문이 열림으로 읽힙니다. EMERGENCY 커넥터의 안전문 입력(7-8, 20-21번 핀 쪽)이 이어져 있어야 닫힘이 됩니다.".to_string());
        }
        if self.serror {
            why.push("심각한 오류 상태입니다. 리셋으로 풀리지 않으니 제어기를 다시 시작하십시오.".to_string());
        }
        if self.error {
            why.push(format!("오류 상태입니다. 리셋(reset)으로 지운 뒤 다시 하십시오. {}", code_explain(&self.code)));
        }
        if !self.auto {
            why.push("Auto 가 꺼져 있어 이 프로그램은 지금 상태 읽기만 됩니다. 까닭은 둘 중 하나입니다. ① RC+ 가 제어기에 접속해 있음(접속해 있는 동안 제어기는 프로그램 모드) → RC+ 의 [Setup]-[PC to Controller Communications] 에서 Disconnect. ② 제어 장치(Control Device)가 Remote Ethernet 이 아니거나 감시 전용 → RC+ 의 [Setup]-[System Configuration]-[Controller]-[Configuration] 에서 Control Device 를 Remote Ethernet 으로, [Remote Control]-[Ethernet] 에서 Use only for monitoring 을 끄고 제어기를 다시 시작.".to_string());
        }
        if !self.ready {
            why.push("Ready 가 꺼져 있습니다 (다른 작업이 돌고 있음).".to_string());
        }
        why
    }

    fn can_move(&self) -> Result<(), String> {
        let why = self.blockers();
        if why.is_empty() {
            Ok(())
        } else {
            Err(why.join(" / "))
        }
    }
}

fn err_text(code: &str) -> &'static str {
    match code.trim() {
        "10" => "명령이 $ 로 시작하지 않음",
        "11" => "명령이 틀렸거나 로그인하지 않음",
        "12" => "명령 형식이 틀림",
        "13" => "로그인 암호가 틀림",
        "14" => "가져올 개수가 범위 밖이거나 빠짐",
        "15" => "변수가 없거나 차원·범위가 틀림",
        "19" => "시간 초과",
        "20" => "제어기가 이 명령을 받을 수 있는 상태가 아님 (감시 전용 설정, 오류·비상정지 상태, 모터 꺼짐 등)",
        "21" => "Execute 가 돌고 있어 실행할 수 없음",
        "98" => "글로벌 IP 주소에서는 로그인 암호가 필요함",
        "99" => "명령 실행이 실패함 (까닭은 제어기 상태의 오류 번호에 있음)",
        _ => "설명서에 없는 오류 번호",
    }
}

// ───────────────────────── 멈춤 ($Abort) ─────────────────────────
// 동작($Execute)을 기다리는 동안에도 같은 연결로 $Abort 를 보낼 수 있다 (설명서: Execute 실행 중 받는 명령).
// Ctrl+C 와 연결 화면의 멈춤 버튼이 이 길을 쓴다. 비상정지 버튼을 대신하지는 못한다.

static ABORT_SOCK: Mutex<Option<TcpStream>> = Mutex::new(None);
static ABORT_SEQ: AtomicU64 = AtomicU64::new(0);

fn abort_register(s: &TcpStream) {
    if let (Ok(mut g), Ok(c)) = (ABORT_SOCK.lock(), s.try_clone()) {
        *g = Some(c);
    }
}

fn abort_now() -> bool {
    ABORT_SEQ.fetch_add(1, Ordering::SeqCst);
    match ABORT_SOCK.lock() {
        Ok(mut g) => match g.as_mut() {
            Some(s) => s.write_all(b"$Abort\r\n").is_ok(),
            None => false,
        },
        Err(_) => false,
    }
}

// Ctrl+C 를 잡는 부분. 바깥 라이브러리 없이 운영체제 함수를 바로 부른다 (Windows·Linux 둘 다).
// 신호 처리 함수 안에서는 표시만 세우고, 따로 도는 스레드가 멈춤 명령을 보내고 끝낸다.
static CTRL_C: AtomicBool = AtomicBool::new(false);
/// 드라이버 시험이 켜 둔 출력 비트 + 1 (0 = 없음). Ctrl+C 로 끝낼 때 이 출력을 끈다.
static DRIVER_OUT: AtomicU64 = AtomicU64::new(0);

/// 켜 둔 드라이버 출력이 있으면 끈다 (멈춤 연결로 바로 보냄).
fn driver_out_off_now() -> bool {
    let n = DRIVER_OUT.load(Ordering::SeqCst);
    if n == 0 {
        return false;
    }
    match ABORT_SOCK.lock() {
        Ok(mut g) => match g.as_mut() {
            Some(s) => s.write_all(format!("$SetIO,{},0\r\n", n - 1).as_bytes()).is_ok(),
            None => false,
        },
        Err(_) => false,
    }
}

#[cfg(windows)]
fn ctrl_c_hook() {
    extern "system" {
        fn SetConsoleCtrlHandler(handler: Option<unsafe extern "system" fn(u32) -> i32>, add: i32) -> i32;
    }
    unsafe extern "system" fn on_event(_kind: u32) -> i32 {
        CTRL_C.store(true, Ordering::SeqCst);
        // 감시 스레드가 멈춤 명령을 보내고 프로그램을 끝낼 때까지 기다린다 (돌아가면 Windows 가 바로 끝내 버림).
        std::thread::sleep(Duration::from_secs(3));
        0
    }
    unsafe {
        SetConsoleCtrlHandler(Some(on_event), 1);
    }
}

#[cfg(unix)]
fn ctrl_c_hook() {
    extern "C" {
        fn signal(signum: i32, handler: usize) -> usize;
    }
    extern "C" fn on_signal(_sig: i32) {
        CTRL_C.store(true, Ordering::SeqCst);
    }
    unsafe {
        signal(2, on_signal as extern "C" fn(i32) as usize); // SIGINT
    }
}

#[cfg(not(any(windows, unix)))]
fn ctrl_c_hook() {}

fn ctrl_c_install() {
    ctrl_c_hook();
    thread::spawn(|| loop {
        thread::sleep(Duration::from_millis(50));
        if CTRL_C.load(Ordering::SeqCst) {
            if driver_out_off_now() {
                eprintln!("\n■ Ctrl+C: 드라이버 출력을 껐습니다.");
            }
            if abort_now() {
                eprintln!("\n■ Ctrl+C: 로봇에 멈춤 명령($Abort)을 보냈습니다.");
                thread::sleep(Duration::from_millis(400));
            }
            std::process::exit(130);
        }
    });
}

// ───────────────────────── Remote Ethernet 연결 ─────────────────────────

struct Link {
    w: TcpStream,
    r: BufReader<TcpStream>,
    echo: bool,
    mute: bool,                         // 켜면 화면용 기록(sink)에 넣지 않음 (2초마다 묻는 글)
    trace: Vec<String>,                 // 주고받은 줄
    sink: Option<Arc<Mutex<Vec<String>>>>, // 연결 화면에 보여 줄 줄
    quick: Duration,                    // 보통 명령을 기다리는 시간
    long: Duration,                     // 동작·모터 명령을 기다리는 시간
    range_warned: bool,                 // 동작 범위를 못 읽었다는 말을 이미 했는지
}

impl Link {
    fn connect(o: &Opts) -> Result<Link, String> {
        let addr = resolve(o)?;
        let bind = pick_bind(o, addr)?;
        if let Some(b) = bind {
            println!("  PC 쪽 주소 {} 에서 보냅니다.", b);
        }
        let t = Duration::from_secs(o.timeout.max(5));
        Link::open(addr, bind, t, t).map_err(|e| {
            format!(
                "제어기 {}:{} 에 연결하지 못했습니다 ({}).\n  확인: 랜선, PC 유선 랜 주소(제어기와 같은 대역), RC+ 의 Remote Ethernet 설정, 포트 번호, --bind (PC 쪽 유선 랜 주소)",
                o.ip, o.port, e
            )
        })
    }

    fn open(addr: SocketAddr, bind: Option<IpAddr>, quick: Duration, long: Duration) -> io::Result<Link> {
        let s = tcp_connect(addr, bind, Duration::from_secs(5))?;
        let _ = s.set_nodelay(true);
        s.set_read_timeout(Some(quick))?;
        abort_register(&s);
        let r = BufReader::new(s.try_clone()?);
        Ok(Link { w: s, r, echo: true, mute: false, trace: Vec::new(), sink: None, quick, long, range_warned: false })
    }

    fn note(&mut self, line: String) {
        if self.echo {
            println!("  {}", line);
        }
        if !self.mute {
            if let Some(sink) = &self.sink {
                if let Ok(mut g) = sink.lock() {
                    g.push(line.clone());
                }
            }
        }
        self.trace.push(line);
        if self.trace.len() > 200 {
            self.trace.drain(..100);
        }
    }

    /// 사람에게 알리는 진행 글.
    fn say(&mut self, line: impl Into<String>) {
        let was = self.mute;
        self.mute = false;
        self.note(format!("· {}", line.into()));
        self.mute = was;
    }

    fn send(&mut self, line: &str) -> Result<String, String> {
        self.send_t(line, self.quick)
    }

    fn send_long(&mut self, line: &str) -> Result<String, String> {
        self.send_t(line, self.long)
    }

    /// 한 줄 보내고 그 명령의 응답 한 줄을 받는다. 성공이면 `#명령,` 뒤의 값.
    /// 기다리는 사이 다른 명령($Abort)의 응답이 끼어들면 넘기고 계속 기다린다.
    fn send_t(&mut self, line: &str, wait: Duration) -> Result<String, String> {
        let shown = if line.starts_with("$Login") { "$Login,****".to_string() } else { line.to_string() };
        let name = line.trim_start_matches('$').split(',').next().unwrap_or("").trim().to_string();
        let seq0 = ABORT_SEQ.load(Ordering::SeqCst);
        let _ = self.w.set_read_timeout(Some(wait));
        self.note(format!("→ {}", shown));
        self.w.write_all(format!("{}\r\n", line).as_bytes()).map_err(|e| format!("보내기 실패: {}", e))?;
        let mut skipped = 0;
        let mut aborted = false;
        loop {
            let mut buf = String::new();
            let n = match read_lossy(&mut self.r, &mut buf) {
                Ok(n) => n,
                Err(e) => {
                    return Err(if aborted {
                        format!("멈춤 명령을 보낸 뒤 {} 의 응답이 오지 않았습니다 (멈춘 것으로 봅니다).", shown)
                    } else {
                        format!("응답을 받지 못함 ({}): {}", shown, e)
                    })
                }
            };
            if n == 0 {
                return Err("제어기가 연결을 끊었습니다.".into());
            }
            // 실제 제어기: Print 의 답은 `#Execute," 값 … CRLF "` 처럼 따옴표 안에 줄바꿈이 들어 있다 (12-20 실물 확인).
            // 따옴표가 닫힐 때까지 다음 줄을 이어 읽는다.
            let mut more = 0;
            while buf.matches('"').count() % 2 == 1 && more < 8 {
                more += 1;
                let mut next = String::new();
                match read_lossy(&mut self.r, &mut next) {
                    Ok(k) if k > 0 => buf = format!("{} {}", buf.trim_end(), next.trim_end()),
                    _ => break,
                }
            }
            let resp = buf.trim().to_string();
            if resp.is_empty() {
                continue;
            }
            self.note(format!("← {}", resp));
            let ok = resp.starts_with('#');
            let Some(body) = resp.strip_prefix('#').or_else(|| resp.strip_prefix('!')) else {
                return Err(format!("알 수 없는 응답: {}", resp));
            };
            let mut parts = body.splitn(2, ',');
            let rname = parts.next().unwrap_or("").trim();
            let rest = parts.next().unwrap_or("").to_string();
            if !rname.is_empty() && !rname.eq_ignore_ascii_case(&name) && skipped < 8 {
                skipped += 1;
                if rname.eq_ignore_ascii_case("Abort") && ABORT_SEQ.load(Ordering::SeqCst) != seq0 {
                    aborted = true;
                    let _ = self.w.set_read_timeout(Some(Duration::from_secs(5)));
                }
                continue;
            }
            if ok {
                return Ok(rest);
            }
            let code = if rest.is_empty() { "?".to_string() } else { rest };
            return Err(if aborted {
                format!("멈춤 명령으로 {} 이 중단됐습니다.", shown)
            } else {
                format!("제어기가 거절: {} → 응답 번호 {} ({})", shown, code, err_text(&code))
            });
        }
    }

    fn login(&mut self, o: &Opts) -> Result<(), String> {
        self.send(&format!("$Login,{}", o.password)).map(|_| ())
    }

    fn status(&mut self) -> Result<Status, String> {
        let v = self.send("$GetStatus")?;
        let mut parts = v.splitn(2, ',');
        let bits: Vec<bool> = parts.next().unwrap_or("").trim().chars().map(|c| c == '1').collect();
        if bits.len() != 11 {
            return Err(format!("상태 글자 수가 11이 아님: {}", v));
        }
        Ok(Status {
            test: bits[0],
            teach: bits[1],
            auto: bits[2],
            warning: bits[3],
            serror: bits[4],
            safeguard: bits[5],
            estop: bits[6],
            error: bits[7],
            paused: bits[8],
            running: bits[9],
            ready: bits[10],
            code: parts.next().unwrap_or("").trim().to_string(),
        })
    }

    fn exec_t(&mut self, spel: &str, wait: Duration) -> Result<String, String> {
        if spel.contains('"') {
            return Err("명령 안에 큰따옴표는 쓸 수 없습니다.".into());
        }
        if spel.len() > 250 {
            return Err("명령이 너무 깁니다 (256바이트 한도).".into());
        }
        self.send_t(&format!("$Execute,\"{}\"", spel), wait)
    }

    /// 실패하면 제어기 상태의 오류 번호를 읽어 까닭을 붙인다.
    fn fail_why(&mut self, e: String) -> String {
        match self.status() {
            Ok(st) if !st.blockers().is_empty() => {
                let mut s = format!("{}\n  제어기 상태: {}", e, st.text());
                let ex = code_explain(&st.code);
                if !ex.is_empty() {
                    s.push_str(&format!("\n  {}", ex));
                }
                if !st.auto {
                    s.push_str("\n  제어 장치가 Remote Ethernet 이 아니어서(감시 전용) 이 프로그램은 상태 읽기만 됩니다.");
                }
                s
            }
            _ => e,
        }
    }

    /// 짧은 명령 (읽기·설정).
    fn exec(&mut self, spel: &str) -> Result<String, String> {
        let q = self.quick;
        match self.exec_t(spel, q) {
            Ok(v) => Ok(v),
            Err(e) => Err(self.fail_why(e)),
        }
    }

    /// 움직이는 명령. 끝난 뒤 제어기 상태도 본다 (설명서: Execute 뒤 GetStatus 로 결과 확인).
    fn exec_move(&mut self, spel: &str) -> Result<f64, String> {
        let l = self.long;
        let t0 = Instant::now();
        match self.exec_t(spel, l) {
            Ok(_) => {}
            Err(e) => return Err(self.fail_why(e)),
        }
        let dt = t0.elapsed().as_secs_f64();
        let st = self.status()?;
        if st.error || st.serror || st.estop {
            return Err(format!("동작 뒤 제어기가 오류 상태입니다: {}\n  {}", st.text(), code_explain(&st.code)));
        }
        Ok(dt)
    }

    /// 지금 관절 펄스 (모터가 꺼져 있어도 읽힘).
    fn pose(&mut self) -> Result<Pose, String> {
        let v = self.exec("Print RealPls(1), RealPls(2), RealPls(3), RealPls(4)")?;
        let n = nums(&v);
        if n.len() < 4 {
            return Err(format!("위치 응답을 읽지 못함: {}", v));
        }
        Ok(Pose { pls: [n[0].round() as i64, n[1].round() as i64, n[2].round() as i64, n[3].round() as i64] })
    }

    /// 제어기에 들어 있는 동작 범위. 못 읽으면 2026-12-20 에 읽어 둔 값을 쓴다.
    fn robot(&mut self) -> Robot {
        let r = self.exec("Print JRange(1,1), JRange(1,2), JRange(2,1), JRange(2,2), JRange(3,1), JRange(3,2), JRange(4,1), JRange(4,2)");
        if let Ok(v) = r {
            let n = nums(&v);
            if n.len() >= 8 && (0..4).all(|j| n[2 * j] < n[2 * j + 1]) {
                let mut range = RANGE_DEFAULT;
                for j in 0..4 {
                    range[j] = (n[2 * j].round() as i64, n[2 * j + 1].round() as i64);
                }
                return Robot { range, from_controller: true };
            }
        }
        if !self.range_warned {
            self.range_warned = true;
            self.say("동작 범위를 제어기에서 읽지 못해 2026-12-20 에 읽어 둔 값을 씁니다.");
        }
        Robot::default()
    }

    fn motor_is_on(&mut self) -> bool {
        let q = self.quick;
        match self.exec_t("Print Motor", q) {
            Ok(v) => nums(&v).first().map(|x| *x >= 1.0).unwrap_or_else(|| v.to_ascii_lowercase().contains("on")),
            Err(_) => false,
        }
    }

    fn logout(&mut self) {
        let _ = self.send("$Logout");
    }
}

// ───────────────────────── 감시 명령 (깃허브 공개 사례에서 따옴, 2026-12-20) ─────────────────────────
// 출처: github.com/Epson-Robots/node-red-contrib-epson-robot (Seiko Epson, Apache-2.0) 의 erc-state.js, status-monitor.js.
// RC+ 7.0 사용 설명서 12.2.5 의 표에는 없지만 엡손이 만든 노드가 쓰는 명령이다 (T 시리즈는 펌웨어 7.4.57.5 부터).
// 그 노드는 "감시 전용" 설정에서 쓰게 되어 있으므로, $Execute 가 거절되는 상태에서도 모터·모델·오류 글을 읽을 수 있다.
// 옛 펌웨어는 모르는 명령에 `!이름,11` 로 답한다. 그때는 그 항목만 비워 둔다 (그 노드와 같은 처리).
// 응답 꼴은 그 노드의 풀이 코드에서 옮겼다. 실제 T6-B602S(펌웨어 7.5.59.0)에서 2026-12-20 에 받은 답:
//   #GetContVer,7. 5. 59. 0 · #GetContType,T · #GetContNo,(일련번호) · #GetContDev,UNKNOWN · #GetRobotInfo,1,3,T6-B602S
//   #GetMotor,1,0,0 · #GetCpuLoad,0.000 · #GetPartWarning,0,0,1,0,0,0 (그리스 = 경고 0423 과 맞음)
//   #GetErrMsg,Communication disconnection between Remote Ethernet and Controller. Re-establish communication.
//   #GetErrFunc,(빈칸 64자),0,0,0,2026/12/20 13:11:05 (명령에서 난 오류라 함수 이름이 빈칸)
// 그래서 움직임을 정하는 곳(motor_is_on, can_move)은 이 값을 쓰지 않는다. 보여 주는 데만 쓴다.

/// 한 줄을 바이트로 읽어 글로 바꾼다. UTF-8 이 아닌 글자(제어기 이름·오류 글의 Win1252·Shift_JIS 등)는 � 로 바꾼다.
/// read_line 은 그런 글자가 오면 오류로 끝나 "응답을 받지 못함"이 된다.
fn read_lossy<R: BufRead>(r: &mut R, out: &mut String) -> io::Result<usize> {
    let mut raw = Vec::new();
    let n = r.read_until(b'\n', &mut raw)?;
    out.push_str(&String::from_utf8_lossy(&raw));
    Ok(n)
}

#[derive(Debug, Clone, Default, PartialEq)]
struct Info {
    firmware: String,             // $GetContVer
    ctrl_type: String,            // $GetContType
    ctrl_serial: String,          // $GetContNo
    ctrl_dev: String,             // $GetContDev (제어 장치)
    robot_type: String,           // $GetRobotInfo
    robot_model: String,
    motor: Option<(bool, bool)>,  // $GetMotor: (모터 켜짐, Power High)
    cpu: Option<f64>,             // $GetCpuLoad (%)
    part_warn: Option<Vec<&'static str>>, // $GetPartWarning: 경고가 켜진 부품 (None = 못 읽음)
}

impl Info {
    fn lines(&self) -> Vec<String> {
        let mut v = Vec::new();
        let or = |s: &str| if s.is_empty() { "(못 읽음)".to_string() } else { s.to_string() };
        if !self.robot_model.is_empty() || !self.firmware.is_empty() {
            v.push(format!("로봇: {} {} · 제어기 {} 펌웨어 {} · 일련번호 {}", self.robot_model, self.robot_type, or(&self.ctrl_type), or(&self.firmware), or(&self.ctrl_serial)));
        }
        if !self.ctrl_dev.is_empty() {
            v.push(format!("제어 장치(Control Device): {}", self.ctrl_dev));
        }
        if let Some((on, high)) = self.motor {
            v.push(format!("모터: {} · {}", if on { "켜짐" } else { "꺼짐" }, if high { "Power High" } else { "저전력(Power Low)" }));
        }
        if let Some(c) = self.cpu {
            v.push(format!("제어기 CPU 부하: {} %", c));
        }
        match &self.part_warn {
            Some(w) if w.is_empty() => v.push("부품 수명 경고: 없음".into()),
            Some(w) => v.push(format!("부품 수명 경고: {}", w.join(", "))),
            None => {}
        }
        v
    }
}

fn robot_type_name(code: &str) -> &'static str {
    match code.trim() {
        "1" => "Joint",
        "2" => "Cartesian",
        "3" => "SCARA",
        "5" => "6축",
        "6" => "RS",
        "7" => "N",
        _ => "",
    }
}

/// `#GetRobotInfo,` 뒤의 값 "로봇 수,종류,모델,종류,모델…" 에서 robot 번째(1부터)의 (종류, 모델).
fn parse_robot_info(v: &str, robot: usize) -> Option<(String, String)> {
    let a: Vec<&str> = v.split(',').map(|x| x.trim()).collect();
    let n: usize = a.first()?.parse().ok()?;
    if robot == 0 || robot > n {
        return None;
    }
    let i = 1 + (robot - 1) * 2;
    Some((robot_type_name(a.get(i)?).to_string(), a.get(i + 1)?.to_string()))
}

/// `#GetMotor,` 뒤의 값 "로봇 수,모터,Power High,모터,Power High…" 에서 robot 번째의 (모터 켜짐, Power High).
fn parse_motor(v: &str, robot: usize) -> Option<(bool, bool)> {
    let a: Vec<&str> = v.split(',').map(|x| x.trim()).collect();
    let n: usize = a.first()?.parse().ok()?;
    if robot == 0 || robot > n {
        return None;
    }
    let bit = |s: &str| match s {
        "0" => Some(false),
        "1" => Some(true),
        _ => None,
    };
    let i = 1 + (robot - 1) * 2;
    Some((bit(a.get(i)?)?, bit(a.get(i + 1)?)?))
}

/// `#GetPartWarning,` 뒤의 값 "배터리,벨트,그리스,모터,감속기,볼스크루" (0·1) 에서 켜진 것의 이름.
fn parse_part_warning(v: &str) -> Option<Vec<&'static str>> {
    const NAMES: [&str; 6] = ["배터리", "벨트", "그리스", "모터", "감속기", "볼스크루"];
    let a: Vec<&str> = v.split(',').map(|x| x.trim()).collect();
    if a.len() < 6 || a.iter().take(6).any(|x| *x != "0" && *x != "1") {
        return None;
    }
    Some((0..6).filter(|i| a[*i] == "1").map(|i| NAMES[i]).collect())
}

/// `#GetErrFunc,` 뒤의 값 "함수 이름(빈칸 채움),줄,작업,로봇,날짜 시각" 또는 "0"(없음).
fn parse_err_func(v: &str) -> Option<String> {
    let a: Vec<&str> = v.split(',').map(|x| x.trim()).collect();
    if a.len() < 4 || a[0].is_empty() || a[0] == "0" {
        return None;
    }
    let when = a.get(4).map(|w| format!(" · {}", w)).unwrap_or_default();
    Some(format!("함수 {} 의 {}번째 줄 (작업 {}, 로봇 {}){}", a[0], a[1], a[2], a[3], when))
}

impl Link {
    /// 감시 명령 하나. 거절(모르는 명령, 받을 수 없는 상태)이면 None. 연결 화면의 기록에는 넣지 않는다.
    fn ask(&mut self, line: &str) -> Option<String> {
        // 엡손 공식 노드는 몇몇 응답 뒤 10 ms 를 쉬고 다음 명령을 보낸다 (0.1.0 "통신 안정화").
        thread::sleep(Duration::from_millis(10));
        let was = self.mute;
        self.mute = true;
        let q = self.quick;
        let r = self.send_t(line, q).ok().map(|v| v.trim().to_string());
        self.mute = was;
        r
    }

    /// 모터와 힘 설정을 $Execute 없이 읽는다 (감시 전용에서도 됨). robot 은 1부터.
    fn motor_state(&mut self, robot: usize) -> Option<(bool, bool)> {
        self.ask("$GetMotor,0").and_then(|v| parse_motor(&v, robot))
    }

    /// 제어기에 들어 있는 오류 글 (영어, 언어 번호 0). 한국어는 제어기에 없다 (영·일·독·불·중 간체·번체).
    fn err_msg(&mut self, code: &str) -> Option<String> {
        let c = code.trim();
        if c.is_empty() || c.parse::<u32>().unwrap_or(0) == 0 {
            return None;
        }
        self.ask(&format!("$GetErrMsg,{},0", c)).filter(|m| !m.is_empty() && m != "0")
    }

    /// 그 오류가 난 함수와 줄. 프로그램이 아니라 명령($Execute)에서 난 오류는 없음(None).
    fn err_func(&mut self, code: &str) -> Option<String> {
        let c = code.trim();
        if c.is_empty() || c.parse::<u32>().unwrap_or(0) == 0 {
            return None;
        }
        self.ask(&format!("$GetErrFunc,{}", c)).and_then(|v| parse_err_func(&v))
    }

    /// 제어기·로봇 정보를 한꺼번에. 못 읽은 항목은 비어 있다.
    fn info(&mut self, robot: usize) -> Info {
        let mut i = Info::default();
        // 공식 노드 주석: 점 뒤에 빈칸이 섞여 온다 ("7. 5. 59. 0")
        i.firmware = self.ask("$GetContVer").map(|v| v.split_whitespace().collect::<String>()).unwrap_or_default();
        i.ctrl_type = self.ask("$GetContType").unwrap_or_default();
        i.ctrl_serial = self.ask("$GetContNo").unwrap_or_default();
        // 실제 T6-B(펌웨어 7.5.59.0, 12-20)는 제어 장치가 Remote Ethernet 일 때 UNKNOWN 으로 답했다. 그 값은 보여 주지 않는다.
        i.ctrl_dev = self.ask("$GetContDev").filter(|d| !d.eq_ignore_ascii_case("UNKNOWN")).unwrap_or_default();
        if let Some((t, m)) = self.ask("$GetRobotInfo").and_then(|v| parse_robot_info(&v, robot)) {
            i.robot_type = t;
            i.robot_model = m;
        }
        i.motor = self.motor_state(robot);
        i.cpu = self.ask("$GetCpuLoad").and_then(|v| v.parse().ok());
        i.part_warn = self.ask(&format!("$GetPartWarning,{}", robot)).and_then(|v| parse_part_warning(&v));
        i
    }
}

fn ask_yes(q: &str) -> bool {
    print!("{} ", q);
    let _ = io::stdout().flush();
    let mut s = String::new();
    if io::stdin().read_line(&mut s).is_err() {
        return false;
    }
    s.trim().eq_ignore_ascii_case("yes")
}

fn is_local(ip: &str) -> bool {
    ip == "127.0.0.1" || ip == "localhost"
}

// ───────────────────────── 모터·속도·이동 (CLI·shell·화면이 함께 씀) ─────────────────────────

/// 사람 확인. 가짜 제어기(127.0.0.1)나 --yes 는 묻지 않는다.
fn confirm_motion(o: &Opts, what: &str) -> Result<(), String> {
    if o.yes || is_local(&o.ip) {
        return Ok(());
    }
    println!();
    println!("  ⚠ 실제 로봇이 움직입니다: {}", what);
    println!("    로봇 둘레에 사람·물건이 없어야 합니다. 비상정지 버튼이 있으면 그 옆에, 없으면 로봇 전원 스위치에 손을 두십시오.");
    println!("    저전력(Power Low)으로 보냅니다. 움직이는 동안 Ctrl+C 를 누르면 멈춤 명령($Abort)을 보냅니다.");
    if !ask_yes("  보내려면 yes 를 치십시오:") {
        return Err("사람이 확인하지 않아 보내지 않았습니다.".into());
    }
    Ok(())
}

/// 모터 켜기. 오래 켜지 않은 로봇은 주 회로 충전(오류 4229, 약 2분)이 먼저 있어, 끝나기를 기다렸다가
/// (오류 2599) 리셋하고 다시 켠다. 2026-12-20 실제 로봇에서 겪은 순서.
fn motors_on(l: &mut Link, o: &Opts) -> Result<(), String> {
    let first = l.send_long(&format!("$SetMotorsOn,{}", o.robot));
    let mut st = l.status()?;
    if first.is_ok() && !st.error && !st.serror {
        return Ok(());
    }
    if !matches!(st.code_num(), 4229 | 2599) {
        return Err(match first {
            Err(e) => format!("{}\n  제어기 상태: {}\n  {}", e, st.text(), code_explain(&st.code)),
            Ok(_) => format!("모터를 켠 뒤 제어기가 오류 상태입니다: {}\n  {}", st.text(), code_explain(&st.code)),
        });
    }
    l.say("주 회로를 충전하는 중입니다 (오래 켜지 않은 로봇은 약 2분). 끝나면 알아서 리셋하고 모터를 다시 켭니다.");
    let t0 = Instant::now();
    let mut told = 0u64;
    loop {
        // 충전이 끝났다는 번호(2599)가 나오기를 기다린다. 번호가 바뀌지 않아도 150초가 지나면 한 번 켜 본다.
        let t1 = Instant::now();
        while st.code_num() == 4229 && t1.elapsed().as_secs() < 150 {
            let el = t0.elapsed().as_secs();
            if el >= told + 10 {
                told = el;
                l.say(format!("충전을 기다리는 중 {}초", el));
            }
            thread::sleep(Duration::from_millis(1000));
            let (was, echo) = (l.mute, l.echo);
            l.mute = true;
            l.echo = false;
            let r = l.status();
            l.mute = was;
            l.echo = echo;
            st = r?;
        }
        l.say(format!("충전 {}초 지남 (상태 번호 {}). 리셋하고 모터를 켭니다.", t0.elapsed().as_secs(), st.code));
        if st.error {
            l.send_long("$Reset")?;
        }
        let r = l.send_long(&format!("$SetMotorsOn,{}", o.robot));
        st = l.status()?;
        if r.is_ok() && !st.error && !st.serror {
            return Ok(());
        }
        if !matches!(st.code_num(), 4229 | 2599) {
            return Err(format!("충전 뒤에도 모터가 켜지지 않았습니다: {}\n  {}", st.text(), code_explain(&st.code)));
        }
        if t0.elapsed().as_secs() > o.charge_wait {
            return Err(format!("주 회로 충전이 {}초 안에 끝나지 않았습니다. 제어기 상태: {}", o.charge_wait, st.text()));
        }
    }
}

/// 낮은 힘·속도 상한. $SetMotorsOn 과 $Reset 은 로봇 설정을 처음 값으로 돌리므로 그 뒤에 다시 보낸다.
fn apply_limits(l: &mut Link, o: &Opts) -> Result<(), String> {
    l.exec("Power Low")?;
    l.exec(&format!("Speed {}", o.speed.round().clamp(1.0, SPEED_CAP) as i64))?;
    l.exec("Accel 30, 30")?;
    l.exec(&format!("SpeedS {}", o.speeds.round().clamp(1.0, SPEEDS_CAP) as i64))?;
    l.exec("AccelS 500")?;
    Ok(())
}

/// 상태 확인 → 모터 켜기(필요하면 충전 기다림) → 낮은 힘·속도.
fn ensure_armed(l: &mut Link, o: &Opts) -> Result<(), String> {
    let mut st = l.status()?;
    l.say(format!("상태: {}", st.text()));
    // 통신이 끊겼던 기록(1502~1504)은 움직임과 상관없는 오류라 알아서 지운다 (12-20 실물: 앞 연결이 로그아웃 없이 끊기면 1504).
    if st.error && !st.estop && !st.serror && st.auto && matches!(st.code_num(), 1502..=1504) {
        l.say(format!("통신이 끊겼던 기록(번호 {})을 리셋으로 지웁니다.", st.code));
        l.send_long("$Reset")?;
        st = l.status()?;
    }
    st.can_move()?;
    l.send(&format!("$SetCurRobot,{}", o.robot))?;
    if !l.motor_is_on() {
        motors_on(l, o)?;
    }
    apply_limits(l, o)
}

/// 관절 펄스 목표로 PTP 이동 (Pulse 문). 걸린 시간 s.
fn move_pulse(l: &mut Link, rb: &Robot, target: [i64; 4], speed: f64) -> Result<f64, String> {
    rb.check_pls(&target)?;
    l.exec(&format!("Speed {}", speed.round().clamp(1.0, SPEED_CAP) as i64))?;
    l.exec_move(&format!("Pulse {}, {}, {}, {}", target[0], target[1], target[2], target[3]))
}

/// 범위 밖 관절을 범위 안으로 (포장 자세에서 처음 꺼냈을 때). 속도 1 %.
/// JTran 같은 한 관절 이동은 다른 관절이 범위 밖이면 오류 4001 로 거절되므로, 모든 관절 목표를 한 번에 주는 Pulse 를 쓴다.
fn act_recover(l: &mut Link, o: &Opts, rb: &Robot) -> Result<String, String> {
    let p = l.pose()?;
    let Some(t) = plan_recover(&p, rb)? else {
        return Ok(format!("모든 관절이 이미 동작 범위 안에 있습니다. {}", p.line()));
    };
    ensure_armed(l, o)?;
    l.say(format!("범위 안으로 옮깁니다 (속도 1 %): {} → {}", p.line(), Pose { pls: t }.line()));
    let dt = move_pulse(l, rb, t, 1.0)?;
    let q = l.pose()?;
    if !q.in_range(rb) {
        return Err(format!("옮긴 뒤에도 범위 밖입니다: {}", q.line()));
    }
    Ok(format!("범위 안으로 옮겼습니다 ({:.1}초). 지금 {}", dt, q.line()))
}

/// 관절 목표로 이동. time = 걸릴 시간(초). 범위 밖 자세에서는 하지 않는다.
fn act_goto(l: &mut Link, o: &Opts, rb: &Robot, target: [i64; 4], time: Option<f64>, name: &str) -> Result<String, String> {
    let p = l.pose()?;
    if !p.in_range(rb) {
        return Err(format!("지금 자세가 동작 범위 밖입니다. 먼저 recover(범위 안으로)를 하십시오. {}", p.line()));
    }
    rb.check_pls(&target)?;
    if (0..4).all(|j| (p.pls[j] - target[j]).abs() <= 30) {
        return Ok(format!("이미 {} 에 있습니다. {}", name, p.line()));
    }
    ensure_armed(l, o)?;
    let mut total = 0.0;
    let mut from = p.clone();
    // Z 가 내려가 있으면 먼저 Z 만 올린다 (팔을 돌릴 때 아래 물건에 걸리지 않게).
    let arm_moves = (p.pls[0] - target[0]).abs() > 30 || (p.pls[1] - target[1]).abs() > 30;
    if arm_moves && target[2] - p.pls[2] > to_pls(2, 1.0) {
        let up = [p.pls[0], p.pls[1], target[2], p.pls[3]];
        l.say(format!("먼저 Z 를 {:.1} mm 까지 올립니다.", to_unit(2, target[2])));
        total += move_pulse(l, rb, up, o.speed.min(5.0))?;
        from = Pose { pls: up };
    }
    let to = Pose { pls: target };
    let (speed, est) = plan_speed(&from.joint(), &to.joint(), time, o.speed);
    let mut plan = format!("{} 로 갑니다: 속도 {} %, 예상 약 {:.0}초", name, speed, est);
    if let Some(t) = time {
        if (est - t).abs() > t * 0.25 + 1.0 {
            plan.push_str(&format!(" (바라신 {:.0}초와 다릅니다. 속도는 1~{} % 사이 정수만 됩니다)", t, SPEED_CAP));
        }
    }
    l.say(plan);
    total += move_pulse(l, rb, target, speed)?;
    let q = l.pose()?;
    let off = (0..4).map(|j| (q.pls[j] - target[j]).abs()).max().unwrap_or(0);
    let mut msg = format!("{} 에 도착했습니다 ({:.1}초, 속도 {} %). 지금 {}", name, total, speed, q.line());
    if off > 100 {
        msg.push_str(&format!(" ⚠ 목표와 {} 펄스 차이가 있습니다.", off));
    }
    Ok(msg)
}

// ───────────────────────── 명령들 ─────────────────────────

fn open_session(o: &Opts) -> Result<(Link, Status), String> {
    println!("제어기 {}:{} 에 연결합니다.", o.ip, o.port);
    let mut l = Link::connect(o)?;
    l.login(o)?;
    let st = l.status()?;
    println!("상태: {}", st.text());
    let ex = code_explain(&st.code);
    if !ex.is_empty() {
        println!("  {}", ex);
    }
    Ok((l, st))
}

fn cmd_status(o: &Opts) -> Result<(), String> {
    let (mut l, st) = open_session(o)?;
    match st.can_move() {
        Ok(()) => println!("동작 명령을 받을 수 있는 상태입니다."),
        Err(_) => {
            println!("동작 명령은 아직 안 됩니다:");
            for b in st.blockers() {
                println!("  - {}", b);
            }
        }
    }
    match l.send("$GetAlm") {
        Ok(v) => {
            let n = nums(&v);
            if n.first().copied().unwrap_or(0.0) > 0.0 {
                println!("정비 알람: {}개 (알람 번호 {})", n[0], n[1..].iter().map(|x| format!("{}", x)).collect::<Vec<_>>().join(", "));
            } else {
                println!("정비 알람: 없음");
            }
        }
        Err(_) => println!("정비 알람은 읽지 못했습니다."),
    }
    // 깃허브 비교(12-20): 엡손 공식 노드가 쓰는 감시 명령. 감시 전용에서도 읽힌다.
    let inf = l.info(o.robot as usize);
    for s in inf.lines() {
        println!("{}", s);
    }
    if !inf.robot_model.is_empty() && !inf.robot_model.to_ascii_uppercase().starts_with("T6-B") {
        println!("  ⚠ 이 프로그램의 팔 길이·펄스 값은 T6-B602S 것입니다. 연결된 로봇은 {} 입니다.", inf.robot_model);
    }
    if let Some(m) = l.err_msg(&st.code) {
        println!("제어기의 오류 글 ({}): {}", st.code.trim(), m);
        if let Some(f) = l.err_func(&st.code) {
            println!("  난 곳: {}", f);
        }
    }
    l.logout();
    Ok(())
}

fn cmd_where(o: &Opts) -> Result<(), String> {
    let (mut l, st) = open_session(o)?;
    let r = (|| -> Result<(), String> {
        st.can_move().map_err(|e| format!("위치를 읽을 수 없는 상태입니다: {}", e))?;
        let rb = l.robot();
        let p = l.pose()?;
        println!("지금 위치{}:", if rb.from_controller { " (동작 범위는 제어기에서 읽음)" } else { "" });
        for line in p.show(&rb) {
            println!("  {}", line);
        }
        if !p.in_range(&rb) {
            println!("  → 동작 범위 밖 자세입니다. `epson_link recover --live` 로 범위 안으로 옮긴 뒤 움직이십시오.");
        }
        if let Ok(v) = l.exec("Print RealPos") {
            println!("  제어기가 준 좌표: {}", v.trim().trim_matches('"').trim());
        }
        Ok(())
    })();
    l.logout();
    r
}

fn cmd_motor(arg: Option<&str>, o: &Opts) -> Result<(), String> {
    let on = match arg {
        Some("on") => true,
        Some("off") => false,
        _ => return Err("쓰는 법: epson_link motor on|off [--live]".into()),
    };
    if on && !o.live {
        return Err("모터를 켜려면 끝에 --live 를 붙이십시오.".into());
    }
    let (mut l, _) = open_session(o)?;
    let r = (|| -> Result<(), String> {
        if on {
            confirm_motion(o, "모터를 켭니다 (팔은 그 자리에서 힘이 들어갑니다)")?;
            ensure_armed(&mut l, o)?;
            println!("모터를 켰습니다 (저전력, 속도 {} %).", o.speed);
        } else {
            l.send_long(&format!("$SetMotorsOff,{}", o.robot)).map_err(|e| l.fail_why(e))?;
            println!("모터를 껐습니다.");
        }
        Ok(())
    })();
    l.logout();
    r
}

fn cmd_reset(o: &Opts) -> Result<(), String> {
    if !o.live {
        return Err("오류를 지우려면 끝에 --live 를 붙이십시오. (비상정지는 리셋으로 풀리지 않고, EMERGENCY 커넥터 쪽 회로가 이어져야 풀립니다.)".into());
    }
    let (mut l, _) = open_session(o)?;
    let r = (|| -> Result<(), String> {
        l.send_long("$Reset").map_err(|e| l.fail_why(e))?;
        let st = l.status()?;
        println!("리셋 뒤 상태: {}", st.text());
        for b in st.blockers() {
            println!("  - {}", b);
        }
        Ok(())
    })();
    l.logout();
    r
}

fn cmd_recover(o: &Opts) -> Result<(), String> {
    let (mut l, st) = open_session(o)?;
    let r = (|| -> Result<(), String> {
        st.can_move()?;
        let rb = l.robot();
        let p = l.pose()?;
        for line in p.show(&rb) {
            println!("  {}", line);
        }
        let Some(t) = plan_recover(&p, &rb)? else {
            println!("모든 관절이 이미 동작 범위 안에 있습니다. 할 일이 없습니다.");
            return Ok(());
        };
        println!("옮길 목표: {}", Pose { pls: t }.line());
        if !o.live {
            println!("여기까지는 보여 주기만 했습니다(보내지 않음). 실제로 옮기려면 끝에 --live 를 붙이십시오.");
            return Ok(());
        }
        confirm_motion(o, "범위 밖 관절을 범위 안으로 몇 도 옮깁니다 (속도 1 %)")?;
        println!("{}", act_recover(&mut l, o, &rb)?);
        Ok(())
    })();
    if r.is_err() && o.live {
        let _ = l.send("$Stop");
    }
    l.logout();
    r
}

fn cmd_goto(o: &Opts, target_of: &dyn Fn(&Pose) -> Result<[i64; 4], String>, name: &str, default_time: Option<f64>) -> Result<(), String> {
    let (mut l, st) = open_session(o)?;
    let r = (|| -> Result<(), String> {
        st.can_move()?;
        let rb = l.robot();
        let p = l.pose()?;
        println!("지금: {}", p.line());
        let target = target_of(&p)?;
        rb.check_pls(&target)?;
        let time = o.time.or(default_time);
        let (speed, est) = plan_speed(&p.joint(), &Pose { pls: target }.joint(), time, o.speed);
        println!("목표: {}", Pose { pls: target }.line());
        println!("속도 {} %, 예상 약 {:.0}초 (저전력에서 잰 값으로 어림).", speed, est);
        if !p.in_range(&rb) {
            return Err("지금 자세가 동작 범위 밖입니다. 먼저 `epson_link recover --live` 를 하십시오.".into());
        }
        if !o.live {
            println!("여기까지는 보여 주기만 했습니다(보내지 않음). 실제로 보내려면 끝에 --live 를 붙이십시오.");
            return Ok(());
        }
        confirm_motion(o, &format!("{} 로 이동합니다", name))?;
        println!("{}", act_goto(&mut l, o, &rb, target, time, name)?);
        Ok(())
    })();
    if r.is_err() && o.live {
        let _ = l.send("$Stop");
    }
    l.logout();
    r
}

fn cmd_home(o: &Opts) -> Result<(), String> {
    cmd_goto(o, &|_| Ok(FRONT_PLS), "정면 자세(J1 90°, J2 0°, Z 0, U 0)", Some(10.0))
}

fn joint_target(args: &[String]) -> Result<[i64; 4], String> {
    if args.len() < 4 {
        return Err("쓰는 법: joint J1° J2° Z(mm) U° — 예) joint 90 0 0 0".into());
    }
    let mut t = [0i64; 4];
    for j in 0..4 {
        let v: f64 = args[j].parse().map_err(|_| format!("숫자가 아님: {}", args[j]))?;
        t[j] = to_pls(j, v);
    }
    Ok(t)
}

fn cmd_joint(args: &[String], o: &Opts) -> Result<(), String> {
    let t = joint_target(args)?;
    cmd_goto(o, &move |_| Ok(t), "관절 목표", None)
}

fn cmd_run(path: &str, o: &Opts) -> Result<(), String> {
    let mut ms = load_motions(path)?;
    println!("읽은 파일: {}", path);
    // 좌표: 스타 CAD 의 T6 모델은 정면이 +X, 실제 제어기는 정면이 +Y (helper 의 CAD_YAW 설명 참고).
    let raw = String::from_utf8_lossy(&fs::read(path).unwrap_or_default()).to_string();
    let marker = raw.contains("frame: controller");
    let from_cad = path.to_ascii_lowercase().ends_with(".json") || raw.contains("시뮬레이터 출력") || raw.contains("simulator output");
    if o.cad_frame && (o.robot_frame || marker) {
        return Err("--cad-frame 과 제어기 좌표 표시(--robot-frame 또는 프로그램 안의 frame: controller)가 함께 있습니다. 하나만 고르십시오.".into());
    }
    if o.cad_frame {
        for m in ms.iter_mut() {
            let (x, y) = (m.x, m.y);
            m.x = -y + 0.0; // -0.0 을 0.0 으로
            m.y = x;
            m.u += CAD_YAW;
            if m.u > 360.0 {
                m.u -= 360.0;
            }
            if let Some(v) = m.via.as_mut() {
                let (x, y) = (v[0], v[1]);
                v[0] = -y + 0.0;
                v[1] = x;
                v[3] += CAD_YAW;
                if v[3] > 360.0 {
                    v[3] -= 360.0;
                }
            }
        }
        println!("스타 CAD 좌표(정면 +X)를 제어기 좌표(정면 +Y)로 90° 돌렸습니다: (X, Y, U) = (-y, x, u + 90).");
    } else if marker || o.robot_frame {
        println!("프로그램 좌표: 제어기 좌표 그대로 보냅니다 (돌리지 않음).");
    } else if from_cad {
        println!("⚠ 스타 CAD 가 쓴 프로그램으로 보이는데 좌표 표시(frame: controller)가 없습니다.");
        println!("  스타 CAD 의 T6 모델은 정면이 +X, 실제 로봇은 정면이 +Y 라서 그대로 보내면 90° 돌아간 자리로 갑니다.");
        println!("  --cad-frame (90° 돌려 보냄) 또는 --robot-frame (그대로 보냄) 을 고르십시오. 아래는 그대로일 때의 값입니다.");
        if o.live {
            return Err("좌표를 고르지 않아 보내지 않았습니다 (--cad-frame 또는 --robot-frame).".into());
        }
    }
    println!("동작 {}개 (좌표는 Epson 기준: Z 0 ~ -200 mm, 정면이 +Y):", ms.len());
    check_all(&ms, &Robot::default())?;
    if !o.live {
        println!();
        println!("여기까지는 보여 주기만 했습니다(보내지 않음). 실제로 보내려면 끝에 --live 를 붙이십시오.");
        return Ok(());
    }
    println!();
    let (l, st) = open_session(o)?;
    send_motions(l, st, &ms, o)
}

/// 검사한 동작들을 차례로 보낸다 (run·circle 이 함께 씀). 동작마다 걸린 시간을 적고, 끝난 자리를 읽어 보여 준다.
fn send_motions(mut l: Link, st: Status, ms: &[Motion], o: &Opts) -> Result<(), String> {
    let mut times: Vec<f64> = Vec::new();
    let res = (|| -> Result<(), String> {
        // 통신이 끊겼던 기록만 남은 상태면 ensure_armed 가 지우므로 여기서는 막지 않는다.
        if !(st.error && matches!(st.code_num(), 1502..=1504) && st.auto && !st.estop && !st.serror) {
            st.can_move()?;
        }
        let rb = l.robot();
        if rb.from_controller {
            check_all(ms, &rb)?;
        }
        let p = l.pose()?;
        if !p.in_range(&rb) {
            return Err(format!("지금 자세가 동작 범위 밖입니다. 먼저 `epson_link recover --live` 를 하십시오. {}", p.line()));
        }
        confirm_motion(o, &format!("동작 {}개를 차례로 보냅니다 (Speed {} %, SpeedS {} mm/s)", ms.len(), o.speed, o.speeds))?;
        ensure_armed(&mut l, o)?;
        for (i, m) in ms.iter().enumerate() {
            println!("P{} / {}  {}", i + 1, ms.len(), m.note);
            let dt = l.exec_move(&m.spel())?;
            println!("  끝 ({:.1}초)", dt);
            times.push(dt);
        }
        Ok(())
    })();
    if res.is_err() {
        // 무엇이든 틀어지면 남은 동작을 멈춘다.
        let _ = l.send("$Stop");
    }
    if let Ok(p) = l.pose() {
        println!("  끝난 자리: {}", p.line());
    }
    if o.motor_off || res.is_err() {
        if l.send_long(&format!("$SetMotorsOff,{}", o.robot)).is_ok() {
            println!("  모터를 껐습니다.");
        }
    }
    if let Ok(st) = l.status() {
        println!("  끝난 뒤 상태: {}", st.text());
    }
    l.logout();
    res?;
    println!("걸린 시간(초):");
    for (i, (m, dt)) in ms.iter().zip(times.iter()).enumerate() {
        println!("  P{:<2} {:>6.1}  {} {}", i + 1, dt, match m.kind { Kind::Go => "Go", Kind::Move => "Move", Kind::Arc3 => "Arc3" }, m.note);
    }
    let arc: f64 = ms.iter().zip(times.iter()).filter(|(m, _)| m.kind == Kind::Arc3).map(|(_, t)| *t).sum();
    if arc > 0.0 {
        println!("  원호 합계 {:.1}초, 전체 {:.1}초", arc, times.iter().sum::<f64>());
    }
    println!("모든 동작을 보냈고 제어기가 끝났다고 답했습니다.");
    Ok(())
}

/// 핸드 I/O 출력으로 허용하는 비트 (2번 팔 위 D-sub 15핀의 출력 12~15).
fn hand_out_ok(n: u32) -> Result<(), String> {
    if (12..=15).contains(&n) {
        Ok(())
    } else {
        Err(format!("출력 {} 번은 허용하지 않습니다. 핸드 I/O 출력 12~15 번만 됩니다 (다른 출력은 무엇이 물려 있는지 모름).", n))
    }
}

/// `io get N` = 입력 비트 읽기, `io set N on|off` = 출력 비트 (--live, 12~15 만).
fn cmd_io(args: &[String], o: &Opts) -> Result<(), String> {
    let usage = "쓰는 법: epson_link io get N  |  epson_link io set N on|off --live";
    let n: u32 = args.get(1).and_then(|v| v.parse().ok()).ok_or(usage)?;
    match args.first().map(|s| s.as_str()) {
        Some("get") => {
            let (mut l, _) = open_session(o)?;
            let r = l.send(&format!("$GetIO,{}", n));
            l.logout();
            println!("입력 {} 번 = {}", n, r?.trim());
            Ok(())
        }
        Some("set") => {
            let on = match args.get(2).map(|s| s.to_ascii_lowercase()).as_deref() {
                Some("on") | Some("1") => true,
                Some("off") | Some("0") => false,
                _ => return Err(usage.into()),
            };
            hand_out_ok(n)?;
            if !o.live {
                return Err("출력을 바꾸려면 끝에 --live 를 붙이십시오.".into());
            }
            let (mut l, st) = open_session(o)?;
            let r = (|| -> Result<(), String> {
                if !st.auto {
                    st.can_move()?;
                }
                if on {
                    confirm_motion(o, &format!("출력 {} 번을 켭니다 (물려 있는 장치가 움직일 수 있습니다. 끌 때까지 켜져 있습니다)", n))?;
                }
                l.send(&format!("$SetIO,{},{}", n, on as u8)).map_err(|e| l.fail_why(e))?;
                println!("출력 {} 번을 {}.", n, if on { "켰습니다" } else { "껐습니다" });
                Ok(())
            })();
            l.logout();
            r
        }
        _ => Err(usage.into()),
    }
}

/// 전동 드라이버만 돌려 보기 (팔은 움직이지 않음): 출력 끔 → 출력 켬 → 멈춤 신호(입력)를 기다림 → 출력 끔.
/// 어떤 경우에도(시간 초과, 통신 오류, Ctrl+C) 출력을 끄고 끝낸다. 엡손 SPEL+ 시험 프로그램(드라이버_시험_RevA.prg)을 대신한다.
fn cmd_driver(sub: Option<&str>, o: &Opts) -> Result<(), String> {
    if sub != Some("test") {
        return Err("쓰는 법: epson_link driver test [--out 12 --stop 18 --max 5] [--live]".into());
    }
    hand_out_ok(o.drv_out)?;
    if !(0.5..=30.0).contains(&o.drv_max) {
        return Err("--max 는 0.5~30 초만 됩니다.".into());
    }
    println!("드라이버 시험: 출력 {} 번(정회전 명령)을 켜고 입력 {} 번(멈춤 신호)을 최대 {:.1}초 기다립니다. 로봇 팔은 움직이지 않습니다.", o.drv_out, o.drv_stop, o.drv_max);
    let (mut l, st) = open_session(o)?;
    let r = (|| -> Result<(), String> {
        let before = l.send(&format!("$GetIO,{}", o.drv_stop))?;
        println!("  시작 전 멈춤 신호(입력 {}) = {}", o.drv_stop, before.trim());
        if !o.live {
            println!("여기까지는 읽기만 했습니다(출력을 켜지 않음). 실제로 돌리려면 끝에 --live 를 붙이십시오.");
            return Ok(());
        }
        if !st.auto {
            st.can_move()?;
        }
        if before.trim() == "1" {
            return Err(format!("시작 전인데 멈춤 신호(입력 {})가 이미 켜져 있습니다. 결선과 신호 박스 상태를 보십시오. 출력은 켜지 않았습니다.", o.drv_stop));
        }
        confirm_motion(o, &format!("전동 드라이버가 돕니다 (출력 {} 번, 최대 {:.1}초). 비트 둘레에 손·물건이 없어야 합니다", o.drv_out, o.drv_max))?;
        l.send(&format!("$SetIO,{},0", o.drv_out)).map_err(|e| l.fail_why(e))?;
        thread::sleep(Duration::from_millis(200));
        DRIVER_OUT.store(o.drv_out as u64 + 1, Ordering::SeqCst);
        let t0 = Instant::now();
        let run = (|| -> Result<Option<f64>, String> {
            l.send(&format!("$SetIO,{},1", o.drv_out))?;
            let (was, echo) = (l.mute, l.echo);
            l.mute = true;
            l.echo = false;
            let mut got = None;
            let mut err = None;
            while t0.elapsed().as_secs_f64() < o.drv_max {
                match l.send(&format!("$GetIO,{}", o.drv_stop)) {
                    Ok(v) if v.trim() == "1" => {
                        got = Some(t0.elapsed().as_secs_f64());
                        break;
                    }
                    Ok(_) => thread::sleep(Duration::from_millis(30)),
                    Err(e) => {
                        err = Some(e);
                        break;
                    }
                }
            }
            l.mute = was;
            l.echo = echo;
            match err {
                Some(e) => Err(e),
                None => Ok(got),
            }
        })();
        // 무슨 일이 있어도 출력을 끈다.
        let off = l.send(&format!("$SetIO,{},0", o.drv_out));
        DRIVER_OUT.store(0, Ordering::SeqCst);
        let on_for = t0.elapsed().as_secs_f64();
        if let Err(e) = &off {
            println!("  ⚠ 출력 {} 번을 끄는 명령이 실패했습니다: {} — 드라이버 전원을 직접 끄십시오.", o.drv_out, e);
        } else {
            println!("  출력 {} 번을 껐습니다 (켜져 있던 시간 {:.2}초).", o.drv_out, on_for);
        }
        thread::sleep(Duration::from_millis(300));
        if let Ok(v) = l.send(&format!("$GetIO,{}", o.drv_stop)) {
            println!("  끈 뒤 멈춤 신호(입력 {}) = {}", o.drv_stop, v.trim());
        }
        match run? {
            Some(t) => {
                println!("OK: 멈춤 신호가 {:.2}초에 들어왔습니다.", t);
                Ok(())
            }
            None => Err(format!("NG: {:.1}초 동안 멈춤 신호(입력 {})가 들어오지 않았습니다. 출력은 껐습니다.", o.drv_max, o.drv_stop)),
        }
    })();
    l.logout();
    r
}

/// 원 한 바퀴: 지금 자리 → 원 시작점 위(Go) → 내려감(Move) → 반원 둘(Arc3) → 올라옴(Move) → 처음 자리(Go).
/// --center x,y,z (제어기 좌표 mm, 정면 +Y, Z 0 ~ -200), --dia 지름, --time 원 한 바퀴에 걸릴 초.
fn cmd_circle(o: &Opts) -> Result<(), String> {
    let c = nums(o.center.as_deref().unwrap_or("0,400,-100"));
    if c.len() != 3 {
        return Err("쓰는 법: epson_link circle --center X,Y,Z --dia 100 --time 10 [--live]  (제어기 좌표 mm, 예: --center 0,400,-100)".into());
    }
    let (cx, cy, cz) = (c[0], c[1], c[2]);
    let r = o.dia / 2.0;
    if !(5.0..=200.0).contains(&r) {
        return Err("--dia 는 10~400 mm 만 됩니다.".into());
    }
    let time = o.time.unwrap_or(10.0);
    let circ = std::f64::consts::TAU * r;
    let want = circ / time;
    let vs = want.round().clamp(1.0, SPEEDS_CAP);
    let d = cx.hypot(cy);
    if d < 1.0 {
        return Err("원 중심이 로봇 축 위에 있습니다.".into());
    }
    // 시작점 = 원에서 베이스와 가장 먼 점 (팔이 가장 펴진 쪽에서 들어감)
    let (ux, uy) = (cx / d, cy / d);
    let s = [cx + r * ux, cy + r * uy];
    let e = [cx - r * ux, cy - r * uy];
    let v1 = [cx - r * uy, cy + r * ux];
    let v2 = [cx + r * uy, cy - r * ux];
    println!("원: 중심 ({:.1}, {:.1}, {:.1}) 지름 {:.1} mm, 둘레 {:.1} mm, {:.0}초 → 직선 속도 {:.0} mm/s (제어기 좌표)", cx, cy, cz, o.dia, circ, time, vs);
    if (want - vs).abs() > 0.6 {
        println!("  ⚠ 바라신 속도 {:.1} mm/s 는 한도(1~{} mm/s) 밖이라 {:.0} mm/s 로 보냅니다. 약 {:.0}초 걸립니다.", want, SPEEDS_CAP, vs, circ / vs);
    }
    // 지금 자리를 읽는다 (읽지 못하면 정면 자세로 보고 계획만 보여 줌).
    let (link, st, start) = match open_session(o) {
        Ok((mut l, st)) => {
            let w = l.pose().map(|p| p.world()).ok();
            (Some(l), Some(st), w)
        }
        Err(e) => {
            if o.live {
                return Err(e);
            }
            println!("  (제어기에 연결하지 못해 정면 자세에서 시작하는 것으로 계획만 보여 줍니다: {})", one_line(&e));
            (None, None, None)
        }
    };
    let mut start = start.unwrap_or([0.0, L1 + L2, 0.0, 90.0]);
    // 팔이 다 펴진 자리는 읽은 값이 도달 거리를 0.001 mm 쯤 넘을 수 있어, 돌아갈 점을 그 안으로 당긴다.
    let sd = start[0].hypot(start[1]);
    if sd > L1 + L2 - 0.002 {
        let k = (L1 + L2 - 0.002) / sd;
        start[0] *= k;
        start[1] *= k;
    }
    start[2] = start[2].min(0.0);
    let (z0, u) = (start[2], start[3]);
    let mk = |kind, p: [f64; 2], z: f64, via: Option<[f64; 2]>, note: &str| Motion {
        kind,
        x: p[0],
        y: p[1],
        z,
        u,
        hand: Hand::Righty,
        note: note.to_string(),
        via: via.map(|v| [v[0], v[1], z, u]),
    };
    let mut ms = vec![mk(Kind::Go, s, z0, None, "원 시작점 위")];
    if (cz - z0).abs() > 0.01 {
        ms.push(mk(Kind::Move, s, cz, None, "원 높이로"));
    }
    ms.push(mk(Kind::Arc3, e, cz, Some(v1), "원호 1/2"));
    ms.push(mk(Kind::Arc3, s, cz, Some(v2), "원호 2/2"));
    if (cz - z0).abs() > 0.01 {
        ms.push(mk(Kind::Move, s, z0, None, "올라옴"));
    }
    ms.push(mk(Kind::Go, [start[0], start[1]], z0, None, "처음 자리로"));
    println!("시작·끝 자리: X {:.1}  Y {:.1}  Z {:.1}  U {:.1}", start[0], start[1], z0, u);
    let chk = check_all(&ms, &Robot::default());
    let (Some(l), Some(st)) = (link, st) else { return chk };
    if let Err(e) = chk {
        let mut l = l;
        l.logout();
        return Err(e);
    }
    if !o.live {
        let mut l = l;
        l.logout();
        println!();
        println!("여기까지는 보여 주기만 했습니다(보내지 않음). 실제로 보내려면 끝에 --live 를 붙이십시오.");
        return Ok(());
    }
    let mut o2 = o.clone();
    o2.speeds = vs;
    send_motions(l, st, &ms, &o2)
}

fn shell_help() {
    println!("  status                 제어기 상태");
    println!("  where                  지금 위치 (관절·펄스·동작 범위 안인지)");
    println!("  on / off               모터 켜기(충전 기다림·낮은 힘·속도 설정 포함) / 끄기");
    println!("  recover                범위 밖 관절을 범위 안으로 (포장 자세에서 처음 꺼냈을 때)");
    println!("  home [초]              정면 자세로 (J1 90°, J2 0°). 초 = 걸릴 시간, 기본 10");
    println!("  joint j1 j2 z u [초]   관절 값으로 이동 (°, °, mm, °)");
    println!("  go x y z u [L]         PTP 이동 (Epson 좌표, z 0~-200). 끝에 L = 왼팔 자세");
    println!("  move x y z u [L]       직선 이동");
    println!("  speed N                PTP 속도 % (1~{})", SPEED_CAP);
    println!("  speeds N               직선 속도 mm/s (1~{})", SPEEDS_CAP);
    println!("  io get N / io set N 0|1   입출력 비트");
    println!("  stop                   모든 작업·명령 멈춤 ($Stop). 움직이는 도중에는 Ctrl+C");
    println!("  reset                  오류 지우기 ($Reset)");
    println!("  quit                   끝내기");
}

fn cmd_shell(o: &Opts) -> Result<(), String> {
    let mut o = o.clone();
    let (mut l, st) = open_session(&o)?;
    if !o.live {
        println!("보기 전용입니다(status, where, io get). 움직이려면 --live 로 다시 여십시오.");
    }
    let mut rb = if st.can_move().is_ok() { l.robot() } else { Robot::default() };
    println!("명령을 치십시오 (help = 목록).");
    let mut armed = false;
    let stdin = io::stdin();
    loop {
        print!("epson> ");
        let _ = io::stdout().flush();
        let mut line = String::new();
        match stdin.lock().read_line(&mut line) {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
        let t: Vec<&str> = line.split_whitespace().collect();
        if t.is_empty() {
            continue;
        }
        let cmd = t[0].to_ascii_lowercase();
        let needs_live =
            matches!(cmd.as_str(), "on" | "go" | "move" | "reset" | "io" | "recover" | "home" | "joint") && !(cmd == "io" && t.get(1) == Some(&"get"));
        if needs_live && !o.live {
            println!("  보기 전용입니다. --live 로 다시 여십시오.");
            continue;
        }
        let secs = |i: usize| t.get(i).and_then(|v| v.parse::<f64>().ok()).filter(|v| *v > 0.0);
        let r: Result<(), String> = match cmd.as_str() {
            "help" | "?" => {
                shell_help();
                Ok(())
            }
            "quit" | "exit" | "q" => break,
            "status" => l.status().map(|s| {
                println!("  상태: {}", s.text());
                for b in s.blockers() {
                    println!("  - {}", b);
                }
            }),
            "where" => (|| {
                if !rb.from_controller {
                    rb = l.robot();
                }
                let p = l.pose()?;
                for s in p.show(&rb) {
                    println!("  {}", s);
                }
                Ok(())
            })(),
            "on" => confirm_motion(&o, "모터를 켭니다").and_then(|_| ensure_armed(&mut l, &o)).map(|_| armed = true),
            "off" => l.send_long(&format!("$SetMotorsOff,{}", o.robot)).map(|_| armed = false),
            "stop" => l.send("$Stop").map(|_| ()),
            "reset" => l.send_long("$Reset").map(|_| armed = false),
            "recover" => (|| {
                if !armed {
                    return Err("먼저 on 을 치십시오 (모터 켜기·낮은 힘).".to_string());
                }
                println!("  {}", act_recover(&mut l, &o, &rb)?);
                Ok(())
            })(),
            "home" | "joint" => (|| {
                if !armed {
                    return Err("먼저 on 을 치십시오 (모터 켜기·낮은 힘).".to_string());
                }
                let (target, time, name) = if cmd == "home" {
                    (FRONT_PLS, secs(1).or(Some(10.0)), "정면 자세")
                } else {
                    let a: Vec<String> = t[1..].iter().map(|s| s.to_string()).collect();
                    (joint_target(&a)?, secs(5), "관절 목표")
                };
                println!("  {}", act_goto(&mut l, &o, &rb, target, time, name)?);
                Ok(())
            })(),
            "speed" | "speeds" => match t.get(1).and_then(|v| v.parse::<f64>().ok()) {
                Some(v) if cmd == "speed" && (1.0..=SPEED_CAP).contains(&v) => {
                    o.speed = v;
                    if armed { l.exec(&format!("Speed {}", v.round() as i64)).map(|_| ()) } else { Ok(()) }
                }
                Some(v) if cmd == "speeds" && (1.0..=SPEEDS_CAP).contains(&v) => {
                    o.speeds = v;
                    if armed { l.exec(&format!("SpeedS {}", v.round() as i64)).map(|_| ()) } else { Ok(()) }
                }
                _ => Err(format!("값이 범위 밖입니다 (speed 1~{}, speeds 1~{})", SPEED_CAP, SPEEDS_CAP)),
            },
            "go" | "move" => (|| {
                if !armed {
                    return Err("먼저 on 을 치십시오 (모터 켜기·낮은 힘).".to_string());
                }
                if t.len() < 5 {
                    return Err("쓰는 법: go x y z u [L]".to_string());
                }
                let mut v = [0.0f64; 4];
                for i in 0..4 {
                    v[i] = t[i + 1].parse::<f64>().map_err(|_| format!("숫자가 아님: {}", t[i + 1]))?;
                }
                let hand = if t.get(5).map(|s| s.eq_ignore_ascii_case("l")).unwrap_or(false) { Hand::Lefty } else { Hand::Righty };
                let m = Motion {
                    kind: if cmd == "go" { Kind::Go } else { Kind::Move },
                    x: v[0],
                    y: v[1],
                    z: v[2],
                    u: v[3],
                    hand,
                    note: String::new(),
                    via: None,
                };
                m.check(&rb)?;
                let p = l.pose()?;
                if !p.in_range(&rb) {
                    return Err("지금 자세가 동작 범위 밖입니다. 먼저 recover 를 하십시오.".to_string());
                }
                l.exec(&format!("Speed {}", o.speed.round() as i64))?;
                l.exec_move(&m.spel()).map(|dt| println!("  끝 ({:.1}초)", dt))
            })(),
            "io" => match (t.get(1).copied(), t.get(2).and_then(|v| v.parse::<u32>().ok()), t.get(3).copied()) {
                (Some("get"), Some(n), _) => l.send(&format!("$GetIO,{}", n)).map(|v| println!("  비트 {} = {}", n, v)),
                (Some("set"), Some(n), Some(v)) if v == "0" || v == "1" => l.send(&format!("$SetIO,{},{}", n, v)).map(|_| ()),
                _ => Err("쓰는 법: io get N | io set N 0|1".to_string()),
            },
            _ => Err("모르는 명령입니다 (help).".to_string()),
        };
        if let Err(e) = r {
            println!("  ✗ {}", e);
        }
    }
    l.logout();
    Ok(())
}

// ───────────────────────── 가짜 제어기 (로봇 없이 시험) ─────────────────────────
// 2026-12-20 실제 로봇에서 겪은 일을 흉내 낸다: 포장 자세(범위 밖), 첫 모터 켜기의 충전(4229 → 2599),
// 범위 밖으로 가는 동작의 거절(4001), 비상정지, 감시 전용 설정($Execute → 20).
// 응답 글의 꼴 가운데 실제 제어기에서 아직 보지 못한 것(Print 의 답, 실패한 Execute 의 답)은 짐작이다.

struct Sim {
    pls: [i64; 4],
    range: [(i64, i64); 4],
    motors: bool,
    auto: bool,
    estop: bool,
    safeguard: bool,
    error: bool,
    warning: bool,
    code: u32,
    charge_needed: bool,
    charge_until: Option<Instant>,
    charge_secs: u64,
    speed: f64,
    fast: f64,
    out: [bool; 16],              // 출력 비트 0~15
    drv_on_at: Option<Instant>,   // 출력 12(드라이버 정회전)가 켜진 때. 1.5초 뒤 입력 18(멈춤 신호)이 들어오는 것으로 흉내
}

impl Sim {
    fn new(o: &Opts) -> Result<Sim, String> {
        let mut s = Sim {
            pls: PACKING_PLS,
            range: RANGE_DEFAULT,
            motors: false,
            auto: true,
            estop: false,
            safeguard: false,
            error: false,
            warning: true,
            code: 423,
            charge_needed: true,
            charge_until: None,
            charge_secs: o.sim_charge,
            speed: 5.0,
            fast: o.sim_fast.max(0.1),
            out: [false; 16],
            drv_on_at: None,
        };
        match o.scenario.as_str() {
            "packing" => {}
            "ready" => {
                s.pls = FRONT_PLS;
                s.charge_needed = false;
                s.warning = false;
                s.code = 0;
            }
            "estop" => {
                s.estop = true;
                s.safeguard = true;
                s.error = true;
                s.code = 1502;
            }
            "monitor" => s.auto = false,
            other => return Err(format!("모르는 상황: {} (packing | ready | estop | monitor)", other)),
        }
        Ok(s)
    }

    fn status_line(&mut self, running: bool) -> String {
        if self.code == 4229 {
            if let Some(t) = self.charge_until {
                if Instant::now() >= t {
                    self.code = 2599;
                }
            }
        }
        let b = |v: bool| if v { '1' } else { '0' };
        let bits: String = [false, false, self.auto, self.warning, false, self.safeguard, self.estop, self.error, false, running, !running]
            .iter()
            .map(|v| b(*v))
            .collect();
        format!("#GetStatus,{},{:04}", bits, self.code)
    }

    fn fail(&mut self, code: u32) -> String {
        self.error = true;
        self.code = code;
        "!Execute,99".to_string()
    }
}

fn lk<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

fn cmd_sim(o: &Opts) -> Result<(), String> {
    let sim = Arc::new(Mutex::new(Sim::new(o)?));
    let lis = TcpListener::bind(("127.0.0.1", o.port)).map_err(|e| format!("포트 {} 를 열지 못함: {}", o.port, e))?;
    println!(
        "가짜 제어기가 127.0.0.1:{} 에서 기다립니다 (실제 로봇 아님, 상황 {}, 동작 시간 1/{}, 충전 {}초). 끝내려면 Ctrl+C.",
        o.port, o.scenario, o.sim_fast, o.sim_charge
    );
    for conn in lis.incoming() {
        let Ok(s) = conn else { continue };
        let sim = sim.clone();
        let idle = Duration::from_secs(o.sim_idle.max(1));
        thread::spawn(move || sim_conn(s, sim, idle));
    }
    Ok(())
}

fn sim_conn(s: TcpStream, sim: Arc<Mutex<Sim>>, idle: Duration) {
    let Ok(mut w) = s.try_clone() else { return };
    let (tx, rx) = mpsc::channel::<String>();
    thread::spawn(move || {
        for line in BufReader::new(s).lines() {
            let Ok(l) = line else { break };
            if tx.send(l.trim().to_string()).is_err() {
                break;
            }
        }
    });
    let mut logged = false;
    loop {
        // 실제 제어기(12-20 확인): 로그인한 채 60초 동안 명령이 없으면 로그인을 끊고 오류 1504 를 남긴다.
        let line = match rx.recv_timeout(idle) {
            Ok(l) => l,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if logged {
                    logged = false;
                    let mut s = lk(&sim);
                    s.error = true;
                    s.code = 1504;
                    println!("[sim] {}초 동안 명령이 없어 로그인을 끊음 (오류 1504)", idle.as_secs());
                }
                continue;
            }
            Err(_) => break,
        };
        if line.is_empty() {
            continue;
        }
        println!("[sim] 받음 {}", line);
        let reply = sim_reply(&line, &mut logged, &sim, &rx, &mut w);
        println!("[sim] 보냄 {}", reply);
        if w.write_all(format!("{}\r\n", reply).as_bytes()).is_err() {
            break;
        }
    }
}

/// 쉼표로 나누되 괄호 안의 쉼표는 두고 나눈다.
fn split_top(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut depth = 0;
    let mut cur = String::new();
    for c in s.chars() {
        match c {
            '(' => {
                depth += 1;
                cur.push(c);
            }
            ')' => {
                depth -= 1;
                cur.push(c);
            }
            ',' if depth == 0 => out.push(std::mem::take(&mut cur)),
            _ => cur.push(c),
        }
    }
    if !cur.trim().is_empty() {
        out.push(cur);
    }
    out
}

fn sim_print(expr: &str, s: &Sim) -> Option<String> {
    let mut vals = Vec::new();
    for item in split_top(expr) {
        let it = item.trim().to_ascii_lowercase();
        let arg = nums(it.split('(').nth(1).unwrap_or(""));
        let j = arg.first().map(|v| *v as usize).unwrap_or(0);
        if it == "realpos" {
            let w = Pose { pls: s.pls }.world();
            vals.push(format!(" X: {:.3} Y: {:.3} Z: {:.3} U: {:.3} V: 0.000 W: 0.000 /R /0", w[0], w[1], w[2], w[3]));
        } else if it == "motor" {
            vals.push(format!(" {}", if s.motors { 1 } else { 0 }));
        } else if it == "power" {
            vals.push(" 0".to_string());
        } else if (it.starts_with("realpls(") || it.starts_with("pls(")) && (1..=4).contains(&j) {
            vals.push(format!(" {}", s.pls[j - 1]));
        } else if it.starts_with("agl(") && (1..=4).contains(&j) {
            vals.push(format!(" {:.3}", to_unit(j - 1, s.pls[j - 1])));
        } else if it.starts_with("jrange(") && (1..=4).contains(&j) && arg.len() >= 2 {
            vals.push(format!(" {}", if arg[1] as i64 == 1 { s.range[j - 1].0 } else { s.range[j - 1].1 }));
        } else {
            return None;
        }
    }
    Some(vals.join(" "))
}

/// 동작 흉내: 걸리는 시간만큼 조금씩 움직이고, 그 사이 $Abort·$GetStatus 를 받는다. true = 끝까지 감.
fn sim_move(sim: &Arc<Mutex<Sim>>, target: [i64; 4], rx: &mpsc::Receiver<String>, w: &mut TcpStream) -> bool {
    let (start, secs) = {
        let s = lk(sim);
        let d: Vec<f64> = (0..4).map(|j| (to_unit(j, target[j]) - to_unit(j, s.pls[j])).abs()).collect();
        let base = (d[0] / RATE_PER_PCT[0]).max(d[1] / RATE_PER_PCT[1]).max(d[2] / 10.0).max(d[3] / 10.0);
        (s.pls, base / s.speed.max(1.0) / s.fast)
    };
    let t0 = Instant::now();
    loop {
        let f = if secs <= 0.0 { 1.0 } else { (t0.elapsed().as_secs_f64() / secs).min(1.0) };
        {
            let mut s = lk(sim);
            for j in 0..4 {
                s.pls[j] = start[j] + ((target[j] - start[j]) as f64 * f).round() as i64;
            }
        }
        if f >= 1.0 {
            return true;
        }
        match rx.recv_timeout(Duration::from_millis(40)) {
            Ok(l) => {
                println!("[sim] 받음(동작 중) {}", l);
                let name = l.trim_start_matches('$').split(',').next().unwrap_or("").to_string();
                let reply = if name == "Abort" {
                    "#Abort,0".to_string()
                } else if name == "GetStatus" {
                    lk(sim).status_line(true)
                } else {
                    format!("!{},21", name)
                };
                println!("[sim] 보냄 {}", reply);
                let _ = w.write_all(format!("{}\r\n", reply).as_bytes());
                if name == "Abort" {
                    return false;
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(_) => return false,
        }
    }
}

fn sim_reply(line: &str, logged: &mut bool, sim: &Arc<Mutex<Sim>>, rx: &mpsc::Receiver<String>, w: &mut TcpStream) -> String {
    let Some(body) = line.strip_prefix('$') else {
        return "!,10".to_string();
    };
    let (name, arg) = match body.find(',') {
        Some(i) => (&body[..i], &body[i + 1..]),
        None => (body, ""),
    };
    if name == "Login" {
        *logged = true;
        return "#Login,0".into();
    }
    if !*logged {
        return format!("!{},11", name);
    }
    let auto = lk(sim).auto;
    let watch = matches!(
        name,
        "GetContName" | "GetContNo" | "GetContVer" | "GetContType" | "GetContDev" | "GetRobotInfo" | "GetMotor" | "GetCpuLoad" | "GetPartWarning" | "GetErrMsg" | "GetErrFunc"
    );
    if !auto && !watch && !matches!(name, "Logout" | "GetStatus" | "GetIO" | "GetCurRobot" | "GetAlm") {
        return format!("!{},20", name); // 감시 전용: 실제 제어기에서 본 답 (2026-12-20)
    }
    match name {
        "Logout" => {
            *logged = false;
            "#Logout,0".into()
        }
        "GetStatus" => lk(sim).status_line(false),
        "GetAlm" => "#GetAlm,0".into(),
        "SetCurRobot" => "#SetCurRobot,0".into(),
        "GetCurRobot" => "#GetCurRobot,1".into(),
        // 감시 명령: 응답 꼴은 엡손 공식 Node-RED 노드의 풀이 코드에서 옮김. 값(제어기 종류·제어 장치 이름·오류 글)은 짐작.
        "GetContName" => "#GetContName,0".into(),
        "GetContNo" => "#GetContNo,SIM00001".into(),
        "GetContVer" => "#GetContVer,7. 5. 59. 0".into(),
        "GetContType" => "#GetContType,T".into(),
        "GetContDev" => format!("#GetContDev,{}", if auto { "Remote Ethernet" } else { "PC" }),
        "GetRobotInfo" => "#GetRobotInfo,1,3,T6-B602S".into(),
        "GetMotor" => format!("#GetMotor,1,{},0", if lk(sim).motors { 1 } else { 0 }),
        "GetCpuLoad" => "#GetCpuLoad,3".into(),
        "GetPartWarning" => "#GetPartWarning,0,0,0,0,0,0".into(),
        "GetErrMsg" => format!("#GetErrMsg,Simulated controller error {}", arg.split(',').next().unwrap_or("").trim()),
        "GetErrFunc" => "#GetErrFunc,0".into(),
        "SetMotorsOn" => {
            let mut s = lk(sim);
            if s.estop || s.safeguard || s.error {
                return "!SetMotorsOn,20".into();
            }
            if s.charge_needed {
                let secs = s.charge_secs;
                let until = *s.charge_until.get_or_insert(Instant::now() + Duration::from_secs(secs));
                if Instant::now() < until {
                    s.error = true;
                    s.code = 4229;
                    return "!SetMotorsOn,99".into();
                }
                s.charge_needed = false;
            }
            s.motors = true;
            s.speed = 5.0;
            "#SetMotorsOn,0".into()
        }
        "SetMotorsOff" => {
            lk(sim).motors = false;
            "#SetMotorsOff,0".into()
        }
        "Reset" => {
            let mut s = lk(sim);
            let _ = s.status_line(false);
            if s.estop {
                return "!Reset,20".into();
            }
            if s.code == 2599 {
                s.charge_needed = false;
            }
            s.error = false;
            s.code = if s.warning { 423 } else { 0 };
            s.speed = 5.0;
            "#Reset,0".into()
        }
        "Stop" | "Abort" | "Pause" | "Continue" => format!("#{},0", name),
        // 가짜 드라이버: 출력 12 를 켜면 1.5초 뒤 입력 18(멈춤)이 켜지고, 그동안 입력 19(도는 중)가 켜진다. 출력을 끄면 둘 다 꺼진다.
        "GetIO" => {
            let n = nums(arg).first().map(|v| *v as i64).unwrap_or(-1);
            let s = lk(sim);
            let ran = s.drv_on_at.map(|t| t.elapsed().as_secs_f64());
            let v = match (n, ran) {
                (18, Some(e)) => e >= 1.5,
                (19, Some(e)) => e < 1.5,
                _ => false,
            };
            format!("#GetIO,{}", v as u8)
        }
        "SetIO" => {
            let v = nums(arg);
            if v.len() != 2 || !(0.0..16.0).contains(&v[0]) {
                return "!SetIO,15".into();
            }
            let (n, on) = (v[0] as usize, v[1] != 0.0);
            let mut s = lk(sim);
            s.out[n] = on;
            if n == 12 {
                s.drv_on_at = if on { Some(Instant::now()) } else { None };
            }
            "#SetIO,0".into()
        }
        "Execute" => {
            {
                let s = lk(sim);
                if s.estop || s.safeguard || s.error {
                    return "!Execute,20".into();
                }
            }
            let cmd = arg.trim().trim_matches('"').trim();
            let low = cmd.to_ascii_lowercase();
            if let Some(expr) = low.strip_prefix("print ") {
                return match sim_print(expr, &lk(sim)) {
                    // 실제 제어기처럼 따옴표 안에 줄바꿈을 넣어 답한다 (12-20 실물에서 본 꼴)
                    Some(v) => format!("#Execute,\" {}\r\n\"", v),
                    None => "!Execute,99".into(),
                };
            }
            let first = low.split_whitespace().next().unwrap_or("");
            match first {
                "speed" => {
                    lk(sim).speed = nums(&low).first().copied().unwrap_or(5.0).clamp(1.0, 100.0);
                    "#Execute,0".into()
                }
                "power" | "accel" | "speeds" | "accels" => "#Execute,0".into(),
                "motor" => {
                    lk(sim).motors = low.contains("on");
                    "#Execute,0".into()
                }
                "arc" | "arc3" => {
                    // 가짜 제어기: 원호는 끝점으로 옮기는 것으로 흉내 (가는 길은 그리지 않음)
                    let (range, motors) = {
                        let s = lk(sim);
                        (s.range, s.motors)
                    };
                    if !motors {
                        return lk(sim).fail(4031);
                    }
                    let rb = Robot { range, from_controller: true };
                    let t = parse_xy(cmd).ok().and_then(|(_, rest)| parse_xy(rest).ok()).and_then(|(v, _)| {
                        let m = Motion { kind: Kind::Move, x: v[0], y: v[1], z: v[2], u: v[3], hand: Hand::Righty, note: String::new(), via: None };
                        m.check(&rb).ok().map(|j| [to_pls(0, j[0]), to_pls(1, j[1]), to_pls(2, j[2]), to_pls(3, j[3])])
                    });
                    let Some(t) = t else { return lk(sim).fail(4001) };
                    if sim_move(sim, t, rx, w) {
                        "#Execute,0".into()
                    } else {
                        "!Execute,99".into()
                    }
                }
                "pulse" | "go" | "move" | "jtran" => {
                    let (cur, range, motors) = {
                        let s = lk(sim);
                        (s.pls, s.range, s.motors)
                    };
                    if !motors {
                        return lk(sim).fail(4031);
                    }
                    let rb = Robot { range, from_controller: true };
                    let target: Option<[i64; 4]> = match first {
                        "pulse" => {
                            let n = nums(&low);
                            if n.len() == 4 { Some([n[0] as i64, n[1] as i64, n[2] as i64, n[3] as i64]) } else { None }
                        }
                        "jtran" => {
                            let n = nums(&low);
                            if n.len() == 2 && (1.0..=4.0).contains(&n[0]) {
                                let j = n[0] as usize - 1;
                                let mut t = cur;
                                t[j] += to_pls(j, n[1]);
                                Some(t)
                            } else {
                                None
                            }
                        }
                        _ if low.contains("ja(") => {
                            // Go JA(j1, j2, j3, j4) / Move JA(…): 관절 값으로 준 점
                            let n = nums(low.split("ja(").nth(1).unwrap_or(""));
                            if n.len() >= 4 { Some([to_pls(0, n[0]), to_pls(1, n[1]), to_pls(2, n[2]), to_pls(3, n[3])]) } else { None }
                        }
                        _ => parse_xy(cmd).ok().and_then(|(v, rest)| {
                            let hand = if rest.trim().eq_ignore_ascii_case("/L") { Hand::Lefty } else { Hand::Righty };
                            let m = Motion { kind: Kind::Go, x: v[0], y: v[1], z: v[2], u: v[3], hand, note: String::new(), via: None };
                            m.check(&rb).ok().map(|j| [to_pls(0, j[0]), to_pls(1, j[1]), to_pls(2, j[2]), to_pls(3, j[3])])
                        }),
                    };
                    // 실제 로봇: 끝난 자세에서 범위 밖인 관절이 하나라도 있으면 4001 (움직이지 않는 관절도 본다).
                    let Some(t) = target.filter(|t| rb.check_pls(t).is_ok()) else {
                        return lk(sim).fail(4001);
                    };
                    if sim_move(sim, t, rx, w) {
                        "#Execute,0".into()
                    } else {
                        "!Execute,99".into()
                    }
                }
                _ => "!Execute,99".into(),
            }
        }
        _ => format!("!{},11", name),
    }
}

// ───────────────────────── 중계 (RC+ 를 유선 랜으로 보내기) ─────────────────────────
// PC 에 제어기와 같은 주소의 공유기가 있을 때, RC+ 는 127.0.0.1 로 붙고 이 중계가 유선 랜으로 넘긴다.

fn pump(mut from: TcpStream, mut to: TcpStream) -> u64 {
    let mut buf = [0u8; 8192];
    let mut n = 0u64;
    loop {
        match from.read(&mut buf) {
            Ok(0) | Err(_) => break,
            Ok(k) => {
                if to.write_all(&buf[..k]).is_err() {
                    break;
                }
                n += k as u64;
            }
        }
    }
    let _ = to.shutdown(Shutdown::Write);
    n
}

fn cmd_relay(o: &Opts) -> Result<(), String> {
    let addr = resolve(o)?;
    let bind = pick_bind(o, addr)?;
    let lis = TcpListener::bind(o.listen.as_str()).map_err(|e| format!("{} 를 열지 못함: {}", o.listen, e))?;
    println!(
        "중계를 시작합니다: {} 로 들어온 연결 → 제어기 {} ({}). 끝내려면 Ctrl+C.",
        o.listen,
        addr,
        bind.map(|b| format!("PC 쪽 주소 {}", b)).unwrap_or_else(|| "보내는 랜은 운영체제에 맡김".into())
    );
    let mut id = 0u32;
    for conn in lis.incoming() {
        let Ok(c) = conn else { continue };
        id += 1;
        let n = id;
        thread::spawn(move || {
            let up = match tcp_connect(addr, bind, Duration::from_secs(5)) {
                Ok(u) => u,
                Err(e) => {
                    println!("[{}] 제어기에 닿지 못함: {}", n, e);
                    return;
                }
            };
            let _ = c.set_nodelay(true);
            let _ = up.set_nodelay(true);
            println!("[{}] 연결됨", n);
            let (Ok(c2), Ok(up2)) = (c.try_clone(), up.try_clone()) else { return };
            let t = thread::spawn(move || pump(c2, up2));
            let down = pump(up, c);
            let sent = t.join().unwrap_or(0);
            println!("[{}] 끝남 (보냄 {} 바이트, 받음 {} 바이트)", n, sent, down);
        });
    }
    Ok(())
}

// ───────────────────────── 연결·제어 화면 (브라우저) ─────────────────────────
// 연결 버튼, 상태, 지금 위치를 보여 준다. `ui --live` 로 열었을 때만 움직이는 버튼(모터, 범위 안으로,
// 정면 자세)이 켜진다. 스타 CAD 에 넣을 때는 이 /api/ 주소들을 그대로 부르면 된다.

const UI_HTML: &str = include_str!("ui.html");

struct Ui {
    link: Option<Link>,
    target: String,
    via: String,
    robot: Robot,
}

struct Shared {
    ui: Mutex<Ui>,
    busy: Mutex<String>,
    feed: Arc<Mutex<Vec<String>>>,
}

fn feed_take(sh: &Shared) -> Vec<String> {
    std::mem::take(&mut *lk(&sh.feed))
}

fn js(s: &str) -> String {
    let mut o = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            '\n' => o.push_str("\\n"),
            '\r' => o.push_str("\\r"),
            '\t' => o.push_str("\\t"),
            c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
            c => o.push(c),
        }
    }
    o.push('"');
    o
}

fn js_list(v: &[String]) -> String {
    format!("[{}]", v.iter().map(|s| js(s)).collect::<Vec<_>>().join(","))
}

fn js_nums(v: &[f64]) -> String {
    format!("[{}]", v.iter().map(|x| format!("{:.3}", x)).collect::<Vec<_>>().join(","))
}

fn status_json(st: &Status) -> String {
    format!(
        "{{\"bits\":[{}],\"code\":{},\"code_text\":{},\"text\":{},\"can_move\":{},\"blockers\":{}}}",
        st.bits().iter().map(|b| if *b { "1" } else { "0" }).collect::<Vec<_>>().join(","),
        js(&st.code),
        js(&code_explain(&st.code)),
        js(&st.text()),
        js(&st.can_move().err().unwrap_or_default()),
        js_list(&st.blockers())
    )
}

fn pose_json(p: &Pose, rb: &Robot) -> String {
    format!(
        "{{\"pls\":[{}],\"joint\":{},\"world\":{},\"lo\":{},\"hi\":{},\"excess\":{},\"in_range\":{}}}",
        p.pls.iter().map(|x| x.to_string()).collect::<Vec<_>>().join(","),
        js_nums(&p.joint()),
        js_nums(&p.world()),
        js_nums(&[rb.lo(0), rb.lo(1), rb.lo(2), rb.lo(3)]),
        js_nums(&[rb.hi(0), rb.hi(1), rb.hi(2), rb.hi(3)]),
        js_nums(&p.excess(rb)),
        p.in_range(rb)
    )
}

fn url_dec(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < b.len() => {
                let h = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok());
                match h {
                    Some(v) => {
                        out.push(v);
                        i += 2;
                    }
                    None => out.push(b'%'),
                }
            }
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn form_parse(body: &str) -> HashMap<String, String> {
    body.split('&')
        .filter(|kv| !kv.is_empty())
        .map(|kv| {
            let mut p = kv.splitn(2, '=');
            (url_dec(p.next().unwrap_or("")), url_dec(p.next().unwrap_or("")))
        })
        .collect()
}

fn http_read(s: &TcpStream) -> Option<(String, String, HashMap<String, String>, String)> {
    let mut r = BufReader::new(s.try_clone().ok()?);
    let mut line = String::new();
    r.read_line(&mut line).ok()?;
    let mut it = line.split_whitespace();
    let method = it.next()?.to_string();
    let path = it.next()?.to_string();
    let mut headers = HashMap::new();
    loop {
        let mut h = String::new();
        if r.read_line(&mut h).ok()? == 0 {
            break;
        }
        let h = h.trim_end();
        if h.is_empty() {
            break;
        }
        if let Some(i) = h.find(':') {
            headers.insert(h[..i].trim().to_ascii_lowercase(), h[i + 1..].trim().to_string());
        }
    }
    let n: usize = headers.get("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
    if n > 65536 {
        return None;
    }
    let mut body = vec![0u8; n];
    r.read_exact(&mut body).ok()?;
    Some((method, path, headers, String::from_utf8_lossy(&body).into_owned()))
}

fn http_send(s: &mut TcpStream, code: &str, ctype: &str, body: &str) {
    let head = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        code,
        ctype,
        body.len()
    );
    let _ = s.write_all(head.as_bytes());
    let _ = s.write_all(body.as_bytes());
    let _ = s.flush();
}

struct Step {
    name: &'static str,
    state: &'static str, // ok | fail | warn | skip
    detail: String,
}

fn steps_json(steps: &[Step]) -> String {
    format!(
        "[{}]",
        steps
            .iter()
            .map(|s| format!("{{\"name\":{},\"state\":{},\"detail\":{}}}", js(s.name), js(s.state), js(&s.detail)))
            .collect::<Vec<_>>()
            .join(",")
    )
}

const STEP_NAMES: [&str; 5] = ["PC 랜 주소", "제어기 응답", "Remote Ethernet 포트", "로그인", "상태 읽기"];

/// 연결 버튼: 다섯 단계를 차례로 확인하고, 다 되면 연결을 쥔다.
fn ui_connect(f: &HashMap<String, String>, base: &Opts, ui: &mut Ui, feed: &Arc<Mutex<Vec<String>>>) -> String {
    if let Some(mut l) = ui.link.take() {
        l.logout();
    }
    ui.target.clear();
    ui.via.clear();
    ui.robot = Robot::default();
    let mut o = base.clone();
    if let Some(v) = f.get("ip") {
        o.ip = v.trim().to_string();
    }
    if let Some(v) = f.get("port") {
        o.port = v.trim().parse().unwrap_or(0);
    }
    o.password = f.get("password").cloned().unwrap_or_default();
    let bind_in = f.get("bind").map(|s| s.trim().to_string()).unwrap_or_default();
    let mut steps: Vec<Step> = Vec::new();
    let mut log: Vec<String> = Vec::new();
    let mut status = String::from("null");
    let mut connected = false;

    let done = |steps: &mut Vec<Step>| {
        while steps.len() < STEP_NAMES.len() {
            let name = STEP_NAMES[steps.len()];
            steps.push(Step { name, state: "skip", detail: "앞 단계가 되지 않아 하지 않았습니다.".into() });
        }
    };

    'run: {
        if o.port == 0 || o.password.contains(',') || o.password.contains('"') {
            steps.push(Step { name: STEP_NAMES[0], state: "fail", detail: "포트 번호가 틀렸거나 암호에 쉼표·큰따옴표가 있습니다.".into() });
            break 'run;
        }
        let addr = match resolve(&o) {
            Ok(a) => a,
            Err(e) => {
                steps.push(Step { name: STEP_NAMES[0], state: "fail", detail: e });
                break 'run;
            }
        };
        let IpAddr::V4(t) = addr.ip() else {
            steps.push(Step { name: STEP_NAMES[0], state: "fail", detail: "IPv4 주소만 됩니다.".into() });
            break 'run;
        };

        // 1. PC 랜 주소
        let cands: Vec<Option<IpAddr>>;
        if t.is_loopback() {
            steps.push(Step { name: STEP_NAMES[0], state: "ok", detail: "이 PC 안의 주소입니다 (가짜 제어기 시험).".into() });
            cands = vec![None];
        } else if !bind_in.is_empty() && bind_in != "auto" {
            match bind_in.parse::<IpAddr>() {
                Ok(b) => {
                    steps.push(Step { name: STEP_NAMES[0], state: "ok", detail: format!("직접 고른 PC 주소 {} 에서 보냅니다.", b) });
                    cands = vec![Some(b)];
                }
                Err(_) => {
                    steps.push(Step { name: STEP_NAMES[0], state: "fail", detail: format!("PC 쪽 랜 주소가 틀림: {}", bind_in) });
                    break 'run;
                }
            }
        } else {
            let locals = local_ipv4s();
            let same = same_net(&locals, t);
            let oc = t.octets();
            if same.is_empty() {
                steps.push(Step {
                    name: STEP_NAMES[0],
                    state: "fail",
                    detail: format!(
                        "PC 에 제어기와 같은 대역({}.{}.{}.x) 주소가 없습니다. 지금 PC 주소: {}. 로봇과 이어진 랜에 고정 주소를 넣어야 합니다.",
                        oc[0],
                        oc[1],
                        oc[2],
                        if locals.is_empty() { "없음".to_string() } else { locals.iter().map(|i| i.to_string()).collect::<Vec<_>>().join(", ") }
                    ),
                });
                cands = vec![None];
            } else {
                steps.push(Step {
                    name: STEP_NAMES[0],
                    state: "ok",
                    detail: format!("제어기와 같은 대역의 PC 주소: {}", same.iter().map(|i| i.to_string()).collect::<Vec<_>>().join(", ")),
                });
                cands = same.into_iter().map(|i| Some(IpAddr::V4(i))).collect();
            }
        }

        // 2·3. 제어기 응답, Remote Ethernet 포트
        let mut chosen: Option<Option<IpAddr>> = None;
        let mut alive = false;
        let mut rc_open = false;
        let mut detail: Vec<String> = Vec::new();
        for c in &cands {
            let (pt, tt) = probe(addr, *c, 1500);
            let (pr, tr) = if o.port != RC_PORT { probe(SocketAddr::new(addr.ip(), RC_PORT), *c, 1500) } else { (pt, tt.clone()) };
            let from = c.map(|i| format!("PC {} 에서", i)).unwrap_or_else(|| "PC 에서".into());
            let mut d = format!("{} 보냄: 포트 {} {}, 확인용 포트 {} {}", from, o.port, tt, RC_PORT, tr);
            if pr == Probe::Open {
                d.push_str(" (엡손 제어기로 보임)");
                rc_open = true;
            }
            detail.push(d);
            if pt == Probe::Open && chosen.is_none() {
                chosen = Some(*c);
            }
            if matches!(pt, Probe::Open | Probe::Refused) || matches!(pr, Probe::Open | Probe::Refused) {
                alive = true;
            }
        }
        steps.push(Step {
            name: STEP_NAMES[1],
            state: if alive { "ok" } else { "fail" },
            detail: format!("{}{}", detail.join(" / "), if alive { "" } else { " — 랜선, 로봇 전원, 제어기 주소를 확인하십시오. 제어기를 막 켰다면 1분쯤 뒤에 다시 누르십시오." }),
        });
        let Some(bind) = chosen else {
            if alive {
                steps.push(Step {
                    name: STEP_NAMES[2],
                    state: "fail",
                    detail: format!(
                        "포트 {} 이 열려 있지 않습니다.{} Epson RC+ 로 제어기에 접속해 [Setup]-[System Configuration]-[Controller]-[Remote Control]-[Ethernet] 에서 \"Use only for monitoring\"(상태만 읽기) 을 켜거나 [Configuration] 의 Control Device 를 Remote Ethernet 으로 바꾸고, Apply 뒤 창을 닫아 제어기를 다시 시작해야 합니다.",
                        o.port,
                        if rc_open { " 제어기는 살아 있습니다." } else { "" }
                    ),
                });
            }
            break 'run;
        };
        ui.via = bind.map(|b| b.to_string()).unwrap_or_else(|| "자동".into());
        steps.push(Step { name: STEP_NAMES[2], state: "ok", detail: format!("포트 {} 열림 (PC 쪽 주소 {})", o.port, ui.via) });

        // 4. 로그인
        let mut l = match Link::open(addr, bind, Duration::from_secs(5), Duration::from_secs(o.timeout.max(5))) {
            Ok(l) => l,
            Err(e) => {
                steps.push(Step { name: STEP_NAMES[3], state: "fail", detail: format!("연결하지 못함: {}", e) });
                break 'run;
            }
        };
        l.echo = false;
        if let Err(e) = l.login(&o) {
            steps.push(Step { name: STEP_NAMES[3], state: "fail", detail: e });
            log = l.trace.clone();
            break 'run;
        }
        steps.push(Step { name: STEP_NAMES[3], state: "ok", detail: "제어기가 로그인을 받았습니다.".into() });

        // 5. 상태 읽기
        match l.status() {
            Ok(st) => {
                let mode = if st.auto { "제어할 수 있는 설정(Auto)" } else { "감시 전용 설정 — 상태 읽기만 됨" };
                steps.push(Step { name: STEP_NAMES[4], state: "ok", detail: format!("{} · {}", st.text(), mode) });
                status = status_json(&st);
                connected = true;
                if st.can_move().is_ok() {
                    ui.robot = l.robot();
                }
                log = l.trace.clone();
                l.sink = Some(feed.clone());
                ui.target = format!("{}:{}", o.ip, o.port);
                ui.link = Some(l);
            }
            Err(e) => {
                steps.push(Step { name: STEP_NAMES[4], state: "fail", detail: e });
                log = l.trace.clone();
                l.logout();
            }
        }
    }
    done(&mut steps);
    format!(
        "{{\"connected\":{},\"target\":{},\"via\":{},\"steps\":{},\"status\":{},\"log\":{}}}",
        connected,
        js(&ui.target),
        js(&ui.via),
        steps_json(&steps),
        status,
        js_list(&log)
    )
}

/// 화면이 2초마다 묻는다. 연결을 쥐고 있으면 상태와 위치를 다시 읽는다. 동작 중이면 진행 글만 준다.
fn ui_status(sh: &Shared) -> String {
    let mut ui = match sh.ui.try_lock() {
        Ok(g) => g,
        Err(TryLockError::Poisoned(p)) => p.into_inner(),
        Err(TryLockError::WouldBlock) => {
            let busy = lk(&sh.busy).clone();
            return format!("{{\"connected\":true,\"busy\":{},\"log\":{}}}", js(&busy), js_list(&feed_take(sh)));
        }
    };
    let ui = &mut *ui;
    let Some(l) = ui.link.as_mut() else {
        return "{\"connected\":false}".into();
    };
    l.mute = true;
    let r = l.status();
    let out = match r {
        Ok(st) => {
            let pose = if st.can_move().is_ok() {
                if !ui.robot.from_controller {
                    ui.robot = l.robot();
                }
                l.pose().ok()
            } else {
                None
            };
            format!(
                "{{\"connected\":true,\"target\":{},\"via\":{},\"status\":{},\"pose\":{},\"log\":{}}}",
                js(&ui.target),
                js(&ui.via),
                status_json(&st),
                pose.map(|p| pose_json(&p, &ui.robot)).unwrap_or_else(|| "null".into()),
                js_list(&feed_take(sh))
            )
        }
        Err(e) => {
            ui.link = None;
            return format!("{{\"connected\":false,\"error\":{}}}", js(&format!("연결이 끊겼습니다: {} (제어기를 다시 켰다면 1분쯤 뒤 다시 연결하십시오)", e)));
        }
    };
    if let Some(l) = ui.link.as_mut() {
        l.mute = false;
    }
    out
}

/// 동작 버튼. 움직이는 것은 `ui --live` 로 열었고 화면에서 사람이 확인했을 때만 한다.
fn ui_do(f: &HashMap<String, String>, base: &Opts, sh: &Shared) -> String {
    let action = f.get("action").map(|s| s.as_str()).unwrap_or("");
    let label = match action {
        "motor_on" => "모터 켜는 중",
        "motor_off" => "모터 끄는 중",
        "recover" => "범위 안으로 옮기는 중",
        "front" => "정면 자세로 가는 중",
        "reset" => "오류 지우는 중",
        _ => return format!("{{\"ok\":false,\"msg\":{}}}", js("모르는 동작입니다.")),
    };
    let moving = matches!(action, "motor_on" | "recover" | "front");
    if (moving || action == "reset") && !base.live {
        return format!("{{\"ok\":false,\"msg\":{}}}", js("움직이는 기능이 꺼져 있습니다. `epson_link ui --live` 로 열어야 켜집니다."));
    }
    if moving && f.get("confirm").map(|s| s.as_str()) != Some("yes") {
        return format!("{{\"ok\":false,\"msg\":{}}}", js("화면에서 사람이 확인하지 않았습니다."));
    }
    let time = f.get("time").and_then(|v| v.trim().parse::<f64>().ok()).filter(|v| *v >= 1.0 && *v <= 120.0);
    let mut ui = lk(&sh.ui);
    *lk(&sh.busy) = label.to_string();
    let Ui { link, robot, .. } = &mut *ui;
    let r: Result<String, String> = (|| {
        let l = link.as_mut().ok_or("연결되어 있지 않습니다. 먼저 연결을 누르십시오.")?;
        l.mute = false;
        match action {
            "motor_on" => ensure_armed(l, base).map(|_| "모터를 켰습니다 (저전력).".to_string()),
            "motor_off" => l.send_long(&format!("$SetMotorsOff,{}", base.robot)).map(|_| "모터를 껐습니다.".to_string()).map_err(|e| l.fail_why(e)),
            "reset" => l.send_long("$Reset").map(|_| "오류를 지웠습니다 ($Reset).".to_string()).map_err(|e| l.fail_why(e)),
            "recover" => {
                if !robot.from_controller {
                    *robot = l.robot();
                }
                act_recover(l, base, robot)
            }
            _ => {
                if !robot.from_controller {
                    *robot = l.robot();
                }
                act_goto(l, base, robot, FRONT_PLS, time.or(Some(10.0)), "정면 자세")
            }
        }
    })();
    if let (Err(e), Some(l)) = (&r, link.as_mut()) {
        l.say(format!("실패: {}", e));
    }
    lk(&sh.busy).clear();
    match r {
        Ok(m) => format!("{{\"ok\":true,\"msg\":{}}}", js(&m)),
        Err(e) => format!("{{\"ok\":false,\"msg\":{}}}", js(&e)),
    }
}

fn ui_handle(mut s: TcpStream, sh: Arc<Shared>, base: Opts) {
    let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
    let Some((method, path, headers, body)) = http_read(&s) else { return };
    let local_only = base.ui_host == "127.0.0.1" || base.ui_host == "localhost";
    if local_only {
        let host = headers.get("host").map(|h| h.as_str()).unwrap_or("");
        if !(host.starts_with("127.0.0.1") || host.starts_with("localhost")) {
            http_send(&mut s, "403 Forbidden", "text/plain", "이 PC 안에서만 열 수 있습니다.");
            return;
        }
    }
    let path = path.split('?').next().unwrap_or("").to_string();
    if path.starts_with("/api/") && !headers.contains_key("x-epson-link") {
        http_send(&mut s, "403 Forbidden", "text/plain", "화면에서 보낸 요청이 아닙니다.");
        return;
    }
    match (method.as_str(), path.as_str()) {
        ("GET", "/") | ("GET", "/index.html") => http_send(&mut s, "200 OK", "text/html", UI_HTML),
        ("GET", "/api/info") => {
            let locals: Vec<String> = local_ipv4s().iter().map(|i| i.to_string()).collect();
            let j = format!(
                "{{\"ip\":{},\"port\":{},\"locals\":{},\"rc_port\":{},\"live\":{},\"version\":{}}}",
                js(&base.ip),
                base.port,
                js_list(&locals),
                RC_PORT,
                base.live,
                js(VERSION)
            );
            http_send(&mut s, "200 OK", "application/json", &j);
        }
        ("POST", "/api/connect") => {
            let f = form_parse(&body);
            let j = {
                let mut g = lk(&sh.ui);
                ui_connect(&f, &base, &mut g, &sh.feed)
            };
            http_send(&mut s, "200 OK", "application/json", &j);
        }
        ("GET", "/api/status") => {
            let j = ui_status(&sh);
            http_send(&mut s, "200 OK", "application/json", &j);
        }
        ("POST", "/api/do") => {
            let f = form_parse(&body);
            let j = ui_do(&f, &base, &sh);
            http_send(&mut s, "200 OK", "application/json", &j);
        }
        ("POST", "/api/stop") => {
            // 연결을 쥔 쪽이 동작을 기다리는 중이어도 바로 나가도록, 잠그지 않고 같은 연결로 $Abort 를 보낸다.
            let sent = abort_now();
            lk(&sh.feed).push(format!("· 멈춤 명령($Abort)을 {}", if sent { "보냈습니다." } else { "보내지 못했습니다 (연결 없음)." }));
            http_send(&mut s, "200 OK", "application/json", &format!("{{\"ok\":{}}}", sent));
        }
        ("POST", "/api/disconnect") => {
            let mut g = lk(&sh.ui);
            if let Some(mut l) = g.link.take() {
                l.logout();
            }
            drop(g);
            http_send(&mut s, "200 OK", "application/json", "{\"connected\":false}");
        }
        _ => http_send(&mut s, "404 Not Found", "text/plain", "없는 주소입니다."),
    }
}

fn cmd_ui(o: &Opts) -> Result<(), String> {
    let lis = TcpListener::bind((o.ui_host.as_str(), o.ui_port)).map_err(|e| format!("화면 포트 {} 를 열지 못함: {}", o.ui_port, e))?;
    let shown = if o.ui_host == "0.0.0.0" { "127.0.0.1" } else { o.ui_host.as_str() };
    let url = format!("http://{}:{}/", shown, o.ui_port);
    println!("연결 화면: {}  (브라우저에서 여십시오. 끝내려면 Ctrl+C)", url);
    if o.live {
        println!("움직이는 버튼이 켜져 있습니다 (--live). 누를 때마다 화면에서 확인을 묻고, 저전력으로만 보냅니다.");
    } else {
        println!("이 화면은 연결·상태·위치 읽기만 합니다. 움직이는 버튼은 `ui --live` 로 열어야 켜집니다.");
    }
    if cfg!(windows) && !o.no_open {
        let _ = Command::new("cmd").args(["/C", "start", "", &url]).spawn();
    }
    let sh = Arc::new(Shared {
        ui: Mutex::new(Ui { link: None, target: String::new(), via: String::new(), robot: Robot::default() }),
        busy: Mutex::new(String::new()),
        feed: Arc::new(Mutex::new(Vec::new())),
    });
    for conn in lis.incoming() {
        let Ok(s) = conn else { continue };
        let sh = sh.clone();
        let base = o.clone();
        thread::spawn(move || ui_handle(s, sh, base));
    }
    Ok(())
}

// ───────────────────────── 스타 CAD 도우미 (helper) ─────────────────────────
// 스타 CAD 크래프트 로봇 작업대의 [실제 로봇 연결] 창은 PC 도우미(http://127.0.0.1:8770)에 글 한 줄씩을 보낸다
// (두산용 sw_robot_link.exe 와 같은 길): POST /robot/connect "ip port", /robot/send "줄", /robot/stop, /robot/close.
// 이 도우미는 그 줄을 엡손 Remote Ethernet 으로 바꿔 보낸다. CAD 의 관절 값은 J1·J2·J4 가 엡손과 같고(°),
// J3 은 내려가는 쪽이 +(mm) 라서 부호만 바꾼다. CAD 의 높이 z 는 엡손 Z + 180.5 mm.

const CAD_ORIGIN: &str = "https://starworks-korea.github.io";
const CAD_FLANGE_Z: f64 = 180.5;
/// 스타 CAD 의 T6 모델은 정면이 +X(J1 0° = 정면, 범위 ±132°), 실제 제어기는 정면이 +Y(J1 90° = 정면, 범위 -42~222°).
/// 그래서 제어기 J1 = CAD J1 + 90°, 제어기 (X, Y) = (-y, x), 제어기 U = CAD u + 90°.
const CAD_YAW: f64 = 90.0;
/// 도우미가 연결을 살려 두려고 상태를 묻는 간격(초). 제어기는 60초 동안 조용하면 끊는다.
const HELPER_KEEPALIVE_S: u64 = 20;

struct Helper {
    link: Option<Link>,
    robot: Robot,
    armed: Option<Instant>,
}

fn cad_to_pls(q: &[f64]) -> [i64; 4] {
    [to_pls(0, q[0] + CAD_YAW), to_pls(1, q[1]), to_pls(2, -q[2]), to_pls(3, q[3])]
}

fn f3(v: f64) -> String {
    let s = format!("{:.3}", v);
    if s == "-0.000" { "0.000".into() } else { s }
}

/// 한 줄(ERR 답에 줄바꿈이 들어가지 않게).
fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn helper_origin_ok(o: &Opts, origin: Option<&String>) -> bool {
    let Some(org) = origin else { return true }; // 브라우저가 아닌 프로그램(같은 PC)
    let org = org.trim_end_matches('/');
    org == CAD_ORIGIN
        || o.allow_origin.iter().any(|a| a == org)
        || org.starts_with("http://127.0.0.1:")
        || org.starts_with("http://localhost:")
        || org == "http://127.0.0.1"
        || org == "http://localhost"
}

fn helper_send(s: &mut TcpStream, code: &str, origin: Option<&String>, body: &str) {
    let mut head = format!(
        "HTTP/1.1 {}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n",
        code,
        body.len()
    );
    if let Some(o) = origin {
        head.push_str(&format!(
            "Access-Control-Allow-Origin: {}\r\nVary: Origin\r\nAccess-Control-Allow-Methods: POST, GET, OPTIONS\r\nAccess-Control-Allow-Headers: content-type\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n",
            o
        ));
    }
    head.push_str("\r\n");
    let _ = s.write_all(head.as_bytes());
    let _ = s.write_all(body.as_bytes());
    let _ = s.flush();
}

fn helper_connect(h: &mut Helper, o: &Opts, body: &str) -> String {
    if let Some(mut l) = h.link.take() {
        l.logout();
    }
    h.armed = None;
    let mut it = body.split_whitespace();
    let mut c = o.clone();
    if let Some(ip) = it.next() {
        c.ip = ip.to_string();
    }
    if let Some(p) = it.next() {
        c.port = match p.parse() {
            Ok(v) => v,
            Err(_) => return format!("ERR 포트 번호가 틀림: {}", p),
        };
    }
    if o.yes && !is_local(&c.ip) {
        return "ERR 이 도우미는 가짜 제어기 시험용(--yes)으로 켜져 있어 127.0.0.1 에만 연결합니다.".into();
    }
    let r = (|| -> Result<String, String> {
        let mut l = Link::connect(&c)?;
        l.login(&c)?;
        let st = l.status()?;
        // 통신이 끊겼던 기록(1502~1504)만 남은 상태는 연결을 막지 않는다. 첫 동작 때 ensure_armed 가 리셋으로 지운다.
        let comm_only = st.error && matches!(st.code_num(), 1502..=1504) && st.auto && !st.estop && !st.serror;
        if !comm_only {
            if let Err(why) = st.can_move() {
                let dev = l.ask("$GetContDev").filter(|d| !d.is_empty() && !d.eq_ignore_ascii_case("UNKNOWN")).map(|d| format!(" 지금 제어 장치: {}.", d)).unwrap_or_default();
                l.logout();
                return Err(format!("제어기에는 닿았지만 동작 명령을 받지 않는 상태입니다 ({}). {}{}", st.text(), why, dev));
            }
        }
        h.robot = l.robot();
        let p = l.pose()?;
        let mut msg = format!("OK EPSON {}:{} · {}", c.ip, c.port, st.text());
        if comm_only {
            msg.push_str(&format!(" · 앞 연결이 끊겼던 기록(번호 {})이 남아 있습니다. 첫 동작 때 리셋으로 지웁니다.", st.code));
        }
        if !p.in_range(&h.robot) {
            msg.push_str(" · 지금 자세가 동작 범위 밖입니다(포장 자세). 먼저 RECOVER 를 보내십시오.");
        }
        if !o.live {
            msg.push_str(" · 보기 전용(읽기만). 움직이려면 도우미를 helper --live 로 켜십시오.");
        }
        h.link = Some(l);
        Ok(msg)
    })();
    match r {
        Ok(m) => m,
        Err(e) => format!("ERR {}", one_line(&e)),
    }
}

/// 모터·저전력·속도 설정. 방금(30초 안) 했으면 다시 하지 않는다 (조그는 줄이 자주 온다).
fn helper_arm(l: &mut Link, o: &Opts, armed: &mut Option<Instant>) -> Result<(), String> {
    if armed.map(|t| t.elapsed() < Duration::from_secs(30)).unwrap_or(false) {
        return Ok(());
    }
    ensure_armed(l, o)?;
    *armed = Some(Instant::now());
    Ok(())
}

fn helper_line(h: &mut Helper, o: &Opts, line: &str) -> String {
    let line = line.trim();
    let (cmd, rest) = match line.find(|c: char| c.is_whitespace()) {
        Some(i) => (&line[..i], line[i + 1..].trim()),
        None => (line, ""),
    };
    let cmd = cmd.to_ascii_uppercase();
    let Helper { link, robot, armed } = h;
    let Some(l) = link.as_mut() else {
        return "ERR 연결되어 있지 않습니다. 먼저 연결하십시오.".into();
    };
    let seq0 = ABORT_SEQ.load(Ordering::SeqCst);
    let moving = matches!(cmd.as_str(), "MJ" | "LJ" | "ML" | "RECOVER" | "MOTOR" | "RESET");
    if moving && !o.live {
        return "ERR 보기 전용입니다. 움직이려면 도우미를 helper --live 로 켜십시오.".into();
    }
    let r: Result<String, String> = (|| match cmd.as_str() {
        "PING" => {
            l.status()?;
            Ok("OK PONG".into())
        }
        "STATUS" => {
            let st = l.status()?;
            let mut s = format!("OK {}", st.text());
            let ex = code_explain(&st.code);
            if !ex.is_empty() {
                s.push_str(&format!(" · {}", ex));
            }
            for b in st.blockers() {
                s.push_str(&format!(" · {}", b));
            }
            // 깃허브 비교(12-20): 모터·힘 설정과 제어기의 오류 글을 $Execute 없이 읽는다.
            if let Some((on, high)) = l.motor_state(o.robot as usize) {
                s.push_str(&format!(" · 모터 {} · {}", if on { "켜짐" } else { "꺼짐" }, if high { "Power High" } else { "저전력" }));
            }
            if let Some(m) = l.err_msg(&st.code) {
                s.push_str(&format!(" · 제어기의 오류 글: {}", one_line(&m)));
            }
            Ok(s)
        }
        "GETJ" => {
            let j = l.pose()?.joint();
            Ok(format!("J {},{},{},{}", f3(j[0] - CAD_YAW), f3(j[1]), f3(-j[2]), f3(j[3])))
        }
        "GETX" => {
            let w = l.pose()?.world();
            // CAD 좌표로 돌려준다: x = Y, y = -X, u = U - 90
            Ok(format!("X {},{},{},{}", f3(w[1]), f3(-w[0]), f3(w[2] + CAD_FLANGE_Z), f3(w[3] - CAD_YAW)))
        }
        "TCP" => Ok("OK TCP".into()), // 엡손은 툴 이름을 쓰지 않음
        "RESET" => {
            *armed = None;
            l.send_long("$Reset").map_err(|e| l.fail_why(e))?;
            Ok("OK RESET".into())
        }
        "MOTOR" => {
            *armed = None;
            if rest.eq_ignore_ascii_case("off") {
                l.send_long(&format!("$SetMotorsOff,{}", o.robot)).map_err(|e| l.fail_why(e))?;
                Ok("OK MOTOR OFF".into())
            } else {
                helper_arm(l, o, armed)?;
                Ok("OK MOTOR ON".into())
            }
        }
        "RECOVER" => {
            *armed = None;
            let m = act_recover(l, o, robot)?;
            *armed = Some(Instant::now());
            Ok(format!("OK DONE {} (제어기 기준 값)", m))
        }
        "MJ" | "LJ" => {
            // MJ q1,q2,q3,q4,속도(°/s)[,가속]  ·  LJ q1,q2,q3,q4,속도(mm/s)[,가속] (그 관절 자세까지 직선으로)
            let v = nums(rest);
            if v.len() < 5 || v.iter().any(|x| !x.is_finite()) {
                return Err("format: 관절 4개와 속도가 있어야 합니다 (q1,q2,q3,q4,vel[,acc])".into());
            }
            let target = cad_to_pls(&v[..4]);
            robot.check_pls(&target).map_err(|e| format!("{} (제어기 기준 값입니다. 제어기 J1 = CAD J1 + 90°)", e))?;
            let p = l.pose()?;
            if !p.in_range(robot) {
                return Err(format!("지금 자세가 동작 범위 밖입니다(포장 자세). 먼저 RECOVER 를 보내십시오. {} (제어기 기준 값)", p.line()));
            }
            if (0..4).all(|j| (p.pls[j] - target[j]).abs() <= 20) {
                return Ok("OK DONE".into());
            }
            helper_arm(l, o, armed)?;
            if cmd == "MJ" {
                let speed = (v[4] / RATE_PER_PCT[0]).round().clamp(1.0, o.speed.clamp(1.0, SPEED_CAP));
                move_pulse(l, robot, target, speed)?;
            } else {
                let sp = v[4].round().clamp(1.0, o.speeds.clamp(1.0, SPEEDS_CAP));
                l.exec(&format!("SpeedS {}", sp as i64))?;
                l.exec_move(&format!(
                    "Move JA({:.3}, {:.3}, {:.3}, {:.3})",
                    to_unit(0, target[0]),
                    to_unit(1, target[1]),
                    to_unit(2, target[2]),
                    to_unit(3, target[3])
                ))?;
            }
            Ok("OK DONE".into())
        }
        "ML" => Err("엡손은 직선 이동을 LJ(관절 값으로 준 목표까지 직선)로 받습니다.".into()),
        "STOP" => {
            abort_now();
            Ok("OK STOP".into())
        }
        _ => Err("unknown: PING, STATUS, GETJ, GETX, MJ, LJ, RECOVER, MOTOR ON|OFF, RESET, STOP".into()),
    })();
    match r {
        Ok(s) => one_line(&s),
        Err(e) => {
            *armed = None;
            if moving && ABORT_SEQ.load(Ordering::SeqCst) != seq0 {
                "OK STOP".into()
            } else {
                format!("ERR {}", one_line(&e))
            }
        }
    }
}

fn helper_handle(mut s: TcpStream, sh: Arc<Mutex<Helper>>, o: Opts) {
    let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
    let Some((method, path, headers, body)) = http_read(&s) else { return };
    let origin = headers.get("origin").cloned();
    let host = headers.get("host").map(|h| h.as_str()).unwrap_or("");
    if !(host.starts_with("127.0.0.1") || host.starts_with("localhost")) {
        helper_send(&mut s, "403 Forbidden", None, "ERR 이 PC 안에서만 부를 수 있습니다.");
        return;
    }
    if !helper_origin_ok(&o, origin.as_ref()) {
        println!("  ✗ 허용하지 않은 페이지의 요청을 거절: {}", origin.as_deref().unwrap_or(""));
        helper_send(&mut s, "403 Forbidden", None, "ERR 허용하지 않은 페이지입니다 (--allow-origin).");
        return;
    }
    let path = path.split('?').next().unwrap_or("").to_string();
    if method == "OPTIONS" {
        helper_send(&mut s, "204 No Content", origin.as_ref(), "");
        return;
    }
    let reply = match (method.as_str(), path.as_str()) {
        ("GET", "/") | ("GET", "/robot") => format!(
            "epson_link {} helper · EPSON Remote Ethernet · {}",
            VERSION,
            if o.live { "live" } else { "read-only" }
        ),
        ("POST", "/robot/connect") => {
            println!("[cad] connect {}", body.trim());
            let r = helper_connect(&mut lk(&sh), &o, &body);
            println!("[cad] ← {}", r);
            r
        }
        ("POST", "/robot/send") => {
            let line = body.trim().to_string();
            println!("[cad] → {}", line);
            let r = if line.eq_ignore_ascii_case("STOP") {
                // 동작을 기다리는 중이어도 바로 나가도록 잠그지 않고 보낸다.
                abort_now();
                "OK STOP".to_string()
            } else {
                helper_line(&mut lk(&sh), &o, &line)
            };
            println!("[cad] ← {}", r);
            r
        }
        ("POST", "/robot/stop") => {
            println!("[cad] STOP");
            abort_now();
            "OK STOP".into()
        }
        ("POST", "/robot/close") => {
            let mut g = lk(&sh);
            if let Some(mut l) = g.link.take() {
                l.logout();
            }
            g.armed = None;
            "OK CLOSED".into()
        }
        _ => {
            helper_send(&mut s, "404 Not Found", origin.as_ref(), "ERR 없는 주소입니다.");
            return;
        }
    };
    helper_send(&mut s, "200 OK", origin.as_ref(), &reply);
}

fn cmd_helper(o: &Opts) -> Result<(), String> {
    let lis = TcpListener::bind(("127.0.0.1", o.helper_port)).map_err(|e| format!("도우미 포트 {} 를 열지 못함: {}", o.helper_port, e))?;
    println!("스타 CAD 도우미: http://127.0.0.1:{}/  (스타 CAD 의 [실제 로봇 연결] 창에서 연결. 끝내려면 Ctrl+C)", o.helper_port);
    println!("요청을 받는 페이지: {}{}", CAD_ORIGIN, o.allow_origin.iter().map(|a| format!(", {}", a)).collect::<String>());
    if o.live {
        println!("움직임 허용(--live): 저전력, 관절 속도 상한 {} %, 직선 속도 상한 {} mm/s.", o.speed, o.speeds);
        if !o.yes {
            println!();
            println!("  ⚠ 이 창이 켜져 있는 동안 스타 CAD 화면에서 실제 로봇을 움직일 수 있습니다.");
            println!("    로봇 둘레에 사람·물건이 없어야 하고, 비상정지 버튼(없으면 로봇 전원 스위치)에 손이 닿아야 합니다.");
            if !ask_yes("  켜려면 yes 를 치십시오:") {
                return Err("사람이 확인하지 않아 켜지 않았습니다.".into());
            }
        }
    } else {
        println!("보기 전용: 상태와 자세 읽기만 합니다. 움직이려면 helper --live 로 켜십시오.");
    }
    let sh = Arc::new(Mutex::new(Helper { link: None, robot: Robot::default(), armed: None }));
    {
        // 제어기는 60초 동안 명령이 없으면 로그인을 끊고 오류 1504 를 남긴다 (12-20 실제 제어기에서 확인).
        // 연결돼 있는 동안 20초마다 상태를 물어 연결을 살려 둔다. 동작 중에는 잠겨 있으므로 건너뛴다.
        let sh = sh.clone();
        thread::spawn(move || loop {
            thread::sleep(Duration::from_secs(HELPER_KEEPALIVE_S));
            if let Ok(mut g) = sh.try_lock() {
                let dead = match g.link.as_mut() {
                    Some(l) => {
                        let (echo, mute) = (l.echo, l.mute);
                        l.echo = false;
                        l.mute = true;
                        let r = l.status();
                        l.echo = echo;
                        l.mute = mute;
                        r.is_err()
                    }
                    None => false,
                };
                if dead {
                    g.link = None;
                    g.armed = None;
                    println!("  ✗ 제어기와의 연결이 끊겼습니다. 스타 CAD 에서 다시 연결하십시오.");
                }
            }
        });
    }
    for conn in lis.incoming() {
        let Ok(s) = conn else { continue };
        let sh = sh.clone();
        let o = o.clone();
        thread::spawn(move || helper_handle(s, sh, o));
    }
    Ok(())
}

// ───────────────────────── 시작 ─────────────────────────

fn usage() {
    println!("epson_link {} — 스타 CAD 크래프트 로봇 동작을 EPSON T6-B602S 로 보내는 통신·제어 프로그램 (Remote Ethernet)", VERSION);
    println!();
    println!("쓰는 법 (--live 가 없으면 보여 주기만 하고 보내지 않음):");
    println!("  epson_link status                제어기 상태, 움직이지 못하는 까닭, 정비 알람");
    println!("  epson_link where                 지금 위치 (관절·펄스·동작 범위 안인지)");
    println!("  epson_link motor on|off --live   모터 켜기(첫 켜기의 충전 약 2분을 기다림) / 끄기");
    println!("  epson_link reset --live          오류 지우기 ($Reset). 비상정지는 이것으로 풀리지 않음");
    println!("  epson_link recover [--live]      범위 밖 관절을 범위 안으로 (상자에서 막 꺼낸 포장 자세일 때)");
    println!("  epson_link home [--time 10] [--live]          정면 자세로 (J1 90°, J2 0°, Z 0, U 0)");
    println!("  epson_link joint J1 J2 Z U [--time 초] [--live]  관절 값으로 이동 (°, °, mm, °)");
    println!("  epson_link run <파일> [--live]   스타 CAD 동작(Go·Move·Arc)을 검사하고 보내기. 동작마다 걸린 시간을 적음");
    println!("  epson_link circle --center X,Y,Z --dia 100 --time 10 [--live]");
    println!("                                   원 한 바퀴 뒤 처음 자리로 (제어기 좌표 mm, 기본 중심 0,400,-100)");
    println!("  epson_link io get N              입력 비트 읽기 (움직임 없음)");
    println!("  epson_link io set N on|off --live  출력 비트 켜기·끄기 (핸드 I/O 12~15 만)");
    println!("  epson_link driver test [--out 12 --stop 18 --max 5] [--live]");
    println!("                                   전동 드라이버만 돌려 보기: 출력 켬 → 멈춤 신호 기다림 → 출력 끔 (팔은 안 움직임)");
    println!("  epson_link shell [--live]        한 줄씩 직접 명령 (where, on, recover, home, go, move, stop …)");
    println!("  epson_link ui [--live]           연결·제어 화면 (브라우저 http://127.0.0.1:8765/)");
    println!("  epson_link sim [--scenario packing|ready|estop|monitor]");
    println!("                                   가짜 제어기 (로봇 없이 시험, 127.0.0.1). packing = 포장 자세 + 첫 충전");
    println!("  epson_link helper [--live]       스타 CAD 의 [실제 로봇 연결] 창이 부르는 PC 도우미 (127.0.0.1:8770)");
    println!("                                   줄 명령: PING, STATUS, GETJ, GETX, MJ, LJ, RECOVER, STOP. --speed = 속도 상한 %");
    println!("  epson_link relay --port 10001 --bind <PC 유선 랜 주소>");
    println!("                                   RC+ 용 중계: 127.0.0.1:10001 → 제어기 (공유기와 주소가 겹칠 때)");
    println!();
    println!("  <파일> = 스타 CAD 의 <이름>.result.json (안에 `robot program` 결과) 또는 SPEL+ 글 파일");
    println!("  움직이려면 제어기의 Control Device 가 Remote Ethernet 이고 RC+ 는 접속을 끊은 상태여야 합니다 (아니면 status 만 됨).");
    println!("  움직이는 동안 Ctrl+C = 멈춤 명령($Abort)을 보내고 끝냄. 비상정지 버튼을 대신하지는 못합니다.");
    println!();
    println!("옵션:");
    println!("  --ip 192.168.0.1   제어기 주소        --port 5000      Remote Ethernet 포트");
    println!("  --password 글      로그인 암호        --robot 1        로봇 번호");
    println!("  --speed 10         PTP 속도 % (≤{})    --speeds 100     직선 속도 mm/s (≤{})", SPEED_CAP, SPEEDS_CAP);
    println!("  --time 10          이동에 걸릴 시간 s (home·joint: 이 시간에 맞춰 속도를 정함)");
    println!("  --timeout 120      동작 하나를 기다리는 시간 s");
    println!("  --yes              사람 확인 질문 건너뛰기 (가짜 제어기 시험용)");
    println!("  --bind 주소|auto   PC 쪽 보내는 랜 주소 (PC 에 같은 대역 주소가 둘일 때 유선 랜 주소를 적음)");
    println!("  --errfile 파일     RC+ 의 ErrmsgE.txt (오류 번호의 원문도 보여 줌. 환경 변수 EPSON_ERRMSG 도 됨)");
    println!("  --ui-port 8765     연결 화면 포트     --ui-host 127.0.0.1  (0.0.0.0 = 다른 PC 에서도 보기)");
    println!("  --listen 127.0.0.1:10001 relay 가 기다리는 주소    --no-open  브라우저를 자동으로 열지 않음");
    println!("  --sim-fast 10      sim: 동작 시간을 1/N 로    --sim-charge 6   sim: 충전 시간 s");
    println!("  --sim-idle 60      sim: 명령이 없으면 로그인을 끊는 시간 s (실제 제어기와 같게 60)");
    println!("  --cad-frame        run: 스타 CAD 좌표(정면 +X)의 프로그램을 제어기 좌표(정면 +Y)로 90° 돌려 보냄");
    println!("  --robot-frame      run: 프로그램이 이미 제어기 좌표임 (돌리지 않음)");
    println!("  --motor-off        run·circle: 끝나면 모터를 끔 (틀어져 멈춘 때는 늘 끔)");
    println!("  --helper-port 8770 helper 포트        --allow-origin 주소  helper 가 요청을 받을 페이지를 더함");
}

fn parse_args(args: &[String]) -> Result<(Vec<String>, Opts), String> {
    let mut o = Opts::default();
    let mut rest = Vec::new();
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        let mut val = |name: &str| -> Result<String, String> {
            i += 1;
            args.get(i).cloned().ok_or(format!("{} 뒤에 값이 없습니다.", name))
        };
        match a {
            "--ip" => o.ip = val(a)?,
            "--port" => o.port = val(a)?.parse().map_err(|_| "포트 번호가 틀림".to_string())?,
            "--password" => o.password = val(a)?,
            "--robot" => o.robot = val(a)?.parse().map_err(|_| "로봇 번호가 틀림".to_string())?,
            "--speed" => o.speed = val(a)?.parse().map_err(|_| "속도 값이 틀림".to_string())?,
            "--speeds" => o.speeds = val(a)?.parse().map_err(|_| "속도 값이 틀림".to_string())?,
            "--time" => o.time = Some(val(a)?.parse().map_err(|_| "시간 값이 틀림".to_string())?),
            "--timeout" => o.timeout = val(a)?.parse().map_err(|_| "시간 값이 틀림".to_string())?,
            "--bind" => o.bind = Some(val(a)?),
            "--errfile" => o.errfile = Some(val(a)?),
            "--ui-host" => o.ui_host = val(a)?,
            "--ui-port" => o.ui_port = val(a)?.parse().map_err(|_| "화면 포트 번호가 틀림".to_string())?,
            "--listen" => o.listen = val(a)?,
            "--scenario" => o.scenario = val(a)?,
            "--sim-fast" => o.sim_fast = val(a)?.parse().map_err(|_| "--sim-fast 값이 틀림".to_string())?,
            "--sim-charge" => o.sim_charge = val(a)?.parse().map_err(|_| "--sim-charge 값이 틀림".to_string())?,
            "--sim-idle" => o.sim_idle = val(a)?.parse().map_err(|_| "--sim-idle 값이 틀림".to_string())?,
            "--helper-port" => o.helper_port = val(a)?.parse().map_err(|_| "--helper-port 값이 틀림".to_string())?,
            "--allow-origin" => o.allow_origin.push(val(a)?.trim_end_matches('/').to_string()),
            "--no-open" => o.no_open = true,
            "--cad-frame" => o.cad_frame = true,
            "--robot-frame" => o.robot_frame = true,
            "--motor-off" => o.motor_off = true,
            "--center" => o.center = Some(val(a)?),
            "--dia" => o.dia = val(a)?.parse().map_err(|_| "--dia 값이 틀림".to_string())?,
            "--out" => o.drv_out = val(a)?.parse().map_err(|_| "--out 값이 틀림".to_string())?,
            "--stop" => o.drv_stop = val(a)?.parse().map_err(|_| "--stop 값이 틀림".to_string())?,
            "--max" => o.drv_max = val(a)?.parse().map_err(|_| "--max 값이 틀림".to_string())?,
            "--live" => o.live = true,
            "--yes" => o.yes = true,
            _ if a.starts_with("--") => return Err(format!("모르는 옵션: {}", a)),
            _ => rest.push(a.to_string()),
        }
        i += 1;
    }
    if !(1.0..=SPEED_CAP).contains(&o.speed) {
        return Err(format!("--speed 는 1~{} % 만 됩니다 (첫 시험 안전 상한).", SPEED_CAP));
    }
    if !(1.0..=SPEEDS_CAP).contains(&o.speeds) {
        return Err(format!("--speeds 는 1~{} mm/s 만 됩니다 (첫 시험 안전 상한).", SPEEDS_CAP));
    }
    if let Some(t) = o.time {
        if !(1.0..=120.0).contains(&t) {
            return Err("--time 은 1~120 초만 됩니다.".into());
        }
    }
    if o.password.contains(',') || o.password.contains('"') {
        return Err("암호에 쉼표·큰따옴표는 쓸 수 없습니다.".into());
    }
    if o.yes && !is_local(&o.ip) {
        return Err("--yes 는 가짜 제어기(127.0.0.1)에서만 됩니다. 실제 로봇은 사람 확인이 필요합니다.".into());
    }
    Ok((rest, o))
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let (rest, o) = match parse_args(&args) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("✗ {}", e);
            return ExitCode::from(2);
        }
    };
    errfile_load(&o);
    ctrl_c_install();
    let r = match rest.first().map(|s| s.as_str()) {
        Some("run") => match rest.get(1) {
            Some(p) => cmd_run(p, &o),
            None => Err("쓰는 법: epson_link run <파일> [--live]".into()),
        },
        Some("circle") => cmd_circle(&o),
        Some("io") => cmd_io(&rest[1..], &o),
        Some("driver") => cmd_driver(rest.get(1).map(|s| s.as_str()), &o),
        Some("status") => cmd_status(&o),
        Some("where") => cmd_where(&o),
        Some("motor") => cmd_motor(rest.get(1).map(|s| s.as_str()), &o),
        Some("recover") => cmd_recover(&o),
        Some("reset") => cmd_reset(&o),
        Some("home") => cmd_home(&o),
        Some("joint") => cmd_joint(&rest[1..], &o),
        Some("shell") => cmd_shell(&o),
        Some("sim") => cmd_sim(&o),
        Some("ui") => {
            let mut u = o.clone();
            if u.bind.is_none() {
                u.bind = Some("auto".into());
            }
            cmd_ui(&u)
        }
        Some("relay") => cmd_relay(&o),
        Some("helper") => {
            let mut u = o.clone();
            if u.bind.is_none() {
                u.bind = Some("auto".into());
            }
            cmd_helper(&u)
        }
        _ => {
            usage();
            Ok(())
        }
    };
    match r {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("✗ {}", e);
            ExitCode::FAILURE
        }
    }
}

// ───────────────────────── 시험 ─────────────────────────
#[cfg(test)]
mod tests {
    #[test]
    fn watch_replies_are_read_like_the_epson_node() {
        // 응답 꼴: Epson-Robots/node-red-contrib-epson-robot 의 erc-state.js
        assert_eq!(super::parse_robot_info("1,3,T6-B602S", 1), Some(("SCARA".to_string(), "T6-B602S".to_string())));
        assert_eq!(super::parse_robot_info("2,3,T6-B602S,5,C8-A901S", 2), Some(("6축".to_string(), "C8-A901S".to_string())));
        assert_eq!(super::parse_robot_info("1,3,T6-B602S", 2), None);
        assert_eq!(super::parse_robot_info("", 1), None);
        assert_eq!(super::parse_motor("1,1,0", 1), Some((true, false)));
        assert_eq!(super::parse_motor("2,0,0,1,1", 2), Some((true, true)));
        assert_eq!(super::parse_motor("1,On,Low", 1), None);
        assert_eq!(super::parse_motor("0", 1), None);
        assert_eq!(super::parse_part_warning("0,0,0,0,0,0"), Some(vec![]));
        assert_eq!(super::parse_part_warning("1,0,1,0,0,0"), Some(vec!["배터리", "그리스"]));
        assert_eq!(super::parse_part_warning("11"), None);
        assert_eq!(super::parse_err_func("0"), None);
        assert!(super::parse_err_func("main                ,12,1,1,2026/12/20 21:55:01").unwrap().contains("main 의 12번째 줄"));
    }

    #[test]
    fn replies_with_non_utf8_bytes_are_still_read() {
        // 0xE9 = Win1252 의 é. read_line 은 여기서 오류로 끝난다.
        let mut r = std::io::BufReader::new(&b"#GetContName,Caf\xe9\r\n#GetStatus,00100000001,0000\r\n"[..]);
        let mut a = String::new();
        assert!(super::read_lossy(&mut r, &mut a).unwrap() > 0);
        assert!(a.starts_with("#GetContName,Caf"));
        let mut b = String::new();
        super::read_lossy(&mut r, &mut b).unwrap();
        assert_eq!(b.trim(), "#GetStatus,00100000001,0000");
    }

    #[test]
    fn cad_front_is_controller_front() {
        // CAD 의 q = (0,0,0,0) 은 정면(+X), 제어기에서는 J1 90° = 327680 pls
        assert_eq!(super::cad_to_pls(&[0.0, 0.0, 0.0, 0.0]), super::FRONT_PLS);
        // CAD 의 범위 끝 ±132° 는 제어기 범위 -42°, 222° 와 같다
        let rb = super::Robot::default();
        assert!(rb.check_pls(&super::cad_to_pls(&[-132.0, 150.0, 200.0, 0.0])).is_ok());
        assert!(rb.check_pls(&super::cad_to_pls(&[132.0, -150.0, 0.0, 0.0])).is_ok());
        assert!(rb.check_pls(&super::cad_to_pls(&[133.0, 0.0, 0.0, 0.0])).is_err());
        // CAD 의 J3 는 아래로 + (mm), 제어기 Z 는 아래로 -
        assert_eq!(super::cad_to_pls(&[0.0, 0.0, 50.0, 0.0])[2], -61440);
    }
    use super::*;

    fn m(x: f64, y: f64, hand: Hand) -> Motion {
        Motion { kind: Kind::Go, x, y, z: 0.0, u: 0.0, hand, note: String::new(), via: None }
    }

    #[test]
    fn pulses_match_what_the_controller_showed() {
        // 2026-12-20 Where: PULSE -161115, 352163 ↔ JOINT -44.252°, 154.759°
        let p = Pose { pls: PACKING_PLS };
        let j = p.joint();
        assert!((j[0] + 44.252).abs() < 0.001 && (j[1] - 154.759).abs() < 0.001);
        // WORLD X 136.451 Y 30.784 U 110.509
        let w = p.world();
        assert!((w[0] - 136.451).abs() < 0.01 && (w[1] - 30.784).abs() < 0.01 && (w[3] - 110.509).abs() < 0.01);
        // 정면 자세: X 0, Y 600
        let f = Pose { pls: FRONT_PLS }.world();
        assert!(f[0].abs() < 0.001 && (f[1] - 600.0).abs() < 0.001);
    }

    #[test]
    fn range_is_minus42_to_222() {
        let rb = Robot::default();
        assert!((rb.lo(0) + 42.0).abs() < 0.01 && (rb.hi(0) - 222.0).abs() < 0.01);
        assert!((rb.hi(1) - 150.0).abs() < 0.01 && (rb.lo(2) + 200.0).abs() < 0.01);
    }

    #[test]
    fn j1_window_follows_the_real_robot() {
        let rb = Robot::default();
        // 정면 곧게: J1 90°
        let j = m(0.0, 600.0, Hand::Righty).check(&rb).unwrap();
        assert!((j[0] - 90.0).abs() < 1e-6 && j[1].abs() < 1e-3);
        // 왼쪽(-X) 곧게: J1 180° — 예전 ±132° 검사는 막았지만 실제 범위 안
        assert!(m(-600.0, 0.0, Hand::Righty).check(&rb).is_ok());
        // 로봇 바로 뒤(-Y) 곧게: J1 270°(= -90°) — 실제 범위 밖
        assert!(m(0.0, -600.0, Hand::Righty).check(&rb).is_err());
        // 너무 멀리
        assert!(m(0.0, 601.0, Hand::Righty).check(&rb).is_err());
    }

    #[test]
    fn packing_pose_is_out_of_range_and_recover_brings_it_in() {
        let rb = Robot::default();
        let p = Pose { pls: PACKING_PLS };
        let e = p.excess(&rb);
        assert!(e[0] < -2.0 && e[1] > 4.0 && e[2] > 0.0 && e[3] == 0.0);
        let t = plan_recover(&p, &rb).unwrap().unwrap();
        assert!(rb.check_pls(&t).is_ok());
        let q = Pose { pls: t }.joint();
        assert!((q[0] + 40.0).abs() < 0.01 && (q[1] - 148.0).abs() < 0.01);
        assert_eq!(t[2], 0); // 0.003 mm 넘은 Z 는 범위 끝에 맞춤
        assert_eq!(t[3], PACKING_PLS[3]); // 범위 안 관절은 그대로
        assert!(plan_recover(&Pose { pls: t }, &rb).unwrap().is_none());
        // 너무 많이 벗어나 있으면 자동으로 옮기지 않음
        assert!(plan_recover(&Pose { pls: [-161115 - 60000, 0, 0, 0] }, &rb).is_err());
    }

    #[test]
    fn speed_for_ten_seconds_matches_what_was_measured() {
        // 2026-12-20: (-16.9°, 121.1°) → (90°, 0°) 를 4 % 로 약 10초
        let (s, est) = plan_speed(&[-16.891, 121.069, 0.0, 0.0], &[90.0, 0.0, 0.0, 0.0], Some(10.0), 10.0);
        assert_eq!(s, 4.0);
        assert!((est - 10.3).abs() < 0.5);
        // 작은 이동은 1 % 아래로 못 내림
        let (s, _) = plan_speed(&[0.0, 0.0, 0.0, 0.0], &[5.0, 5.0, 0.0, 0.0], Some(10.0), 10.0);
        assert_eq!(s, 1.0);
        // 시간을 안 주면 기본 속도
        let (s, _) = plan_speed(&[0.0, 0.0, 0.0, 0.0], &[90.0, 0.0, 0.0, 0.0], None, 10.0);
        assert_eq!(s, 10.0);
    }

    #[test]
    fn numbers_are_read_from_loose_text() {
        assert_eq!(nums("\" -161115  352163  4  1\""), vec![-161115.0, 352163.0, 4.0, 1.0]);
        assert_eq!(nums(" X: -182.632 Y: 240.114 Z: -20.002 U: -36.156")[..2], [-182.632, 240.114]);
    }

    #[test]
    fn sim_print_and_split() {
        assert_eq!(split_top("JRange(1,1), JRange(1,2), Motor").len(), 3);
        let o = Opts::default();
        let s = Sim::new(&o).unwrap();
        assert_eq!(nums(&sim_print("realpls(1), realpls(2), realpls(3), realpls(4)", &s).unwrap()), vec![-161115.0, 352163.0, 4.0, 1.0]);
        assert_eq!(nums(&sim_print("jrange(1,1), jrange(1,2)", &s).unwrap()), vec![-152918.0, 808278.0]);
    }

    #[test]
    fn known_codes_have_text() {
        for c in ["0423", "0502", "1502", "2599", "4001", "4229"] {
            assert!(code_explain(c).len() > 20, "{}", c);
        }
        assert!(code_explain("0000").is_empty());
    }
}
