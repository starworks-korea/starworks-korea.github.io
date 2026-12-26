//! 바꿀 글의 표. file: "main" = src/main.rs, "ui" = src/ui.html. old 를 count 번 찾아 new 로 바꾼다.

pub struct Rep {
    pub file: &'static str,
    pub old: &'static str,
    pub new: &'static str,
    pub count: usize,
}

pub const REPS: &[Rep] = &[
    Rep {
        file: "main",
        count: 1,
        old: r#"            let mut buf = String::new();
            let n = match self.r.read_line(&mut buf) {"#,
        new: r#"            let mut buf = String::new();
            let n = match read_lossy(&mut self.r, &mut buf) {"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"                match self.r.read_line(&mut next) {"#,
        new: r#"                match read_lossy(&mut self.r, &mut next) {"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"    range_warned: bool,                 // 동작 범위를 못 읽었다는 말을 이미 했는지
"#,
        new: r#"    range_warned: bool,                 // 동작 범위를 못 읽었다는 말을 이미 했는지
    last_io: Instant,                   // 마지막으로 명령을 보낸 때 (도우미가 조용한 시간을 잼)
"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"quick, long, range_warned: false })"#,
        new: r#"quick, long, range_warned: false, last_io: Instant::now() })"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"        self.note(format!("→ {}", shown));
        self.w.write_all(format!("{}\r\n", line).as_bytes())"#,
        new: r#"        self.note(format!("→ {}", shown));
        self.last_io = Instant::now();
        self.w.write_all(format!("{}\r\n", line).as_bytes())"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"fn ask_yes(q: &str) -> bool {
"#,
        new: r#"// ───────────────────────── 감시 명령 (깃허브 공개 사례에서 따옴, 2026-12-20) ─────────────────────────
// 출처: github.com/Epson-Robots/node-red-contrib-epson-robot (Seiko Epson, Apache-2.0) 의 erc-state.js, status-monitor.js.
// RC+ 7.0 사용 설명서 12.2.5 의 표에는 없지만 엡손이 만든 노드가 쓰는 명령이다 (T 시리즈는 펌웨어 7.4.57.5 부터).
// 그 노드는 "감시 전용" 설정에서 쓰게 되어 있으므로, $Execute 가 거절되는 상태에서도 모터·모델·오류 글을 읽을 수 있다.
// 옛 펌웨어는 모르는 명령에 `!이름,11` 로 답한다. 그때는 그 항목만 비워 둔다 (그 노드와 같은 처리).
// 응답 꼴은 그 노드의 풀이 코드에서 옮겼고 가짜 제어기로만 시험했다. 실제 T6-B 의 답은 status 명령으로 확인할 것.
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
        i.ctrl_dev = self.ask("$GetContDev").unwrap_or_default();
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
"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"        Err(_) => println!("정비 알람은 읽지 못했습니다."),
    }
    l.logout();
    Ok(())"#,
        new: r#"        Err(_) => println!("정비 알람은 읽지 못했습니다."),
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
    Ok(())"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"            for b in st.blockers() {
                s.push_str(&format!(" · {}", b));
            }
            Ok(s)
        }
        "GETJ" => {"#,
        new: r#"            for b in st.blockers() {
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
        "GETJ" => {"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"        if let Err(why) = st.can_move() {
            l.logout();
            return Err(format!("제어기에는 닿았지만 동작 명령을 받지 않는 상태입니다 ({}). {}", st.text(), why));"#,
        new: r#"        if let Err(why) = st.can_move() {
            let dev = l.ask("$GetContDev").filter(|d| !d.is_empty()).map(|d| format!(" 지금 제어 장치: {}.", d)).unwrap_or_default();
            l.logout();
            return Err(format!("제어기에는 닿았지만 동작 명령을 받지 않는 상태입니다 ({}). {}{}", st.text(), why, dev));"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"    let sh = Arc::new(Mutex::new(Helper { link: None, robot: Robot::default(), armed: None }));
"#,
        new: r#"    let sh = Arc::new(Mutex::new(Helper { link: None, robot: Robot::default(), armed: None }));
    // 깃허브 비교(12-20): 제어기는 Remote Ethernet 제한 시간(기본 60초) 동안 명령이 없으면 연결을 끊고 1504 를 남긴다.
    // 엡손 공식 노드는 그보다 짧은 간격으로 상태를 묻는다. 도우미도 20초 넘게 조용하면 $GetStatus 를 한 번 보낸다.
    // 동작을 기다리는 중(잠겨 있음)이면 건너뛴다. 움직이는 명령은 보내지 않는다.
    {
        let sh = sh.clone();
        thread::spawn(move || loop {
            thread::sleep(Duration::from_secs(5));
            let mut h = match sh.try_lock() {
                Ok(g) => g,
                Err(_) => continue,
            };
            let Some(l) = h.link.as_mut() else { continue };
            if l.last_io.elapsed() < Duration::from_secs(HELPER_KEEPALIVE_SECS) {
                continue;
            }
            let (echo, mute) = (l.echo, l.mute);
            l.echo = false;
            l.mute = true;
            let r = l.status();
            l.echo = echo;
            l.mute = mute;
            if let Err(e) = r {
                println!("  · 제어기와의 연결이 끊겼습니다 ({}). 스타 CAD 에서 다시 연결하십시오.", one_line(&e));
                h.link = None;
                h.armed = None;
            }
        });
    }
"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"const CAD_FLANGE_Z: f64 = 180.5;
"#,
        new: r#"const CAD_FLANGE_Z: f64 = 180.5;
/// 도우미가 이만큼 조용하면 상태를 한 번 묻는다 (제어기 제한 시간 기본 60초보다 짧게).
const HELPER_KEEPALIVE_SECS: u64 = 20;
"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"    if !auto && !matches!(name, "Logout" | "GetStatus" | "GetIO" | "GetCurRobot" | "GetAlm") {"#,
        new: r#"    let watch = matches!(
        name,
        "GetContName" | "GetContNo" | "GetContVer" | "GetContType" | "GetContDev" | "GetRobotInfo" | "GetMotor" | "GetCpuLoad" | "GetPartWarning" | "GetErrMsg" | "GetErrFunc"
    );
    if !auto && !watch && !matches!(name, "Logout" | "GetStatus" | "GetIO" | "GetCurRobot" | "GetAlm") {"#,
    },
    Rep {
        file: "main",
        count: 1,
        old: r##"        "GetCurRobot" => "#GetCurRobot,1".into(),
"##,
        new: r##"        "GetCurRobot" => "#GetCurRobot,1".into(),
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
"##,
    },
    Rep {
        file: "main",
        count: 1,
        old: r#"mod tests {
    #[test]
    fn cad_front_is_controller_front() {"#,
        new: r##"mod tests {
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
    fn cad_front_is_controller_front() {"##,
    },
    Rep {
        file: "ui",
        count: 1,
        old: r#"async function poll() {
  try {"#,
        new: r#"// 깃허브 비교(12-20): 엡손 공식 Node-RED 노드처럼, 연결이 끊기면 60초를 센 뒤 다시 연결한다 (될 때까지 되풀이).
// 다시 연결은 로그인과 상태 읽기만 한다. 사람이 [연결 끊기]를 누르면 그만둔다.
let reTimer = null, reWanted = false;
function stopReconnect() { clearInterval(reTimer); reTimer = null; }
function startReconnect(why) {
  stopReconnect(); reWanted = true; let left = 60;
  reTimer = setInterval(() => {
    if (left <= 0) { stopReconnect(); $("form").requestSubmit(); return; }
    setBadge("fail", why + " · " + left + "초 뒤 다시 연결"); left--;
  }, 1000);
}
async function poll() {
  try {"#,
    },
    Rep {
        file: "ui",
        count: 1,
        old: r#"    } else { setConnected(false); setBadge("fail", d.error || "연결 안 됨"); drawFlags(null); }
  } catch (e) { setConnected(false); setBadge("fail", "연결 프로그램이 꺼졌습니다"); }"#,
        new: r#"    } else { setConnected(false); setBadge("fail", d.error || "연결 안 됨"); drawFlags(null); if (d.error) { addLog(["· " + d.error]); startReconnect("연결이 끊겼습니다"); } }
  } catch (e) { setConnected(false); setBadge("fail", "연결 프로그램이 꺼졌습니다"); }"#,
    },
    Rep {
        file: "ui",
        count: 1,
        old: r#"  ev.preventDefault();
  $("btnConnect").disabled = true; setBadge("busy", "연결하는 중"); drawSteps(null, true);"#,
        new: r#"  ev.preventDefault(); stopReconnect();
  $("btnConnect").disabled = true; setBadge("busy", "연결하는 중"); drawSteps(null, true);"#,
    },
    Rep {
        file: "ui",
        count: 1,
        old: r#"    if (d.connected) { lastStatus = d.status; drawFlags(d.status); drawMeta(d.status); setConnected(true, d); poll(); }
    else { setConnected(false); const f = d.steps.find(s => s.state === "fail"); setBadge("fail", "연결 안 됨 · " + (f ? f.name + " 단계" : "")); drawFlags(null); drawMeta(null); }"#,
        new: r#"    if (d.connected) { reWanted = false; lastStatus = d.status; drawFlags(d.status); drawMeta(d.status); setConnected(true, d); poll(); }
    else { setConnected(false); const f = d.steps.find(s => s.state === "fail"); setBadge("fail", "연결 안 됨 · " + (f ? f.name + " 단계" : "")); drawFlags(null); drawMeta(null); if (reWanted) startReconnect("다시 연결하지 못했습니다"); }"#,
    },
    Rep {
        file: "ui",
        count: 1,
        old: r#"  try { await api("/api/disconnect", { x: 1 }); } catch (e) {}
  setConnected(false);"#,
        new: r#"  stopReconnect(); reWanted = false;
  try { await api("/api/disconnect", { x: 1 }); } catch (e) {}
  setConnected(false);"#,
    },
];
