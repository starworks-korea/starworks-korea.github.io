//! USB 카메라(UVC)에서 MJPEG 한 장을 새로 받아 온다.
//! 찍을 때만 장치를 열고 바로 닫는다. 두 대가 USB 대역을 동시에 잡지 않게 하려는 것이다.
//! 구조체는 64비트 리눅스(x86_64, aarch64)의 linux/videodev2.h 배치를 바이트 위치로 읽고 쓴다.
#[cfg(not(all(target_os = "linux", target_pointer_width = "64", target_endian = "little")))]
compile_error!("64비트 리눅스(x86_64, aarch64)에서만 빌드합니다");

use std::ffi::CString;
use std::io;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const QUERYCAP: u32 = 0x8068_5600;
const S_FMT: u32 = 0xc0d0_5605;
const REQBUFS: u32 = 0xc014_5608;
const QUERYBUF: u32 = 0xc058_5609;
const QBUF: u32 = 0xc058_560f;
const DQBUF: u32 = 0xc058_5611;
const STREAMON: u32 = 0x4004_5612;
const STREAMOFF: u32 = 0x4004_5613;
const S_CTRL: u32 = 0xc008_561c;
const CID_POWER_LINE: u32 = 0x0098_0918;
const CID_EXPOSURE_PRIORITY: u32 = 0x009a_0903;
const CID_FOCUS_ABSOLUTE: u32 = 0x009a_090a;
const CID_FOCUS_AUTO: u32 = 0x009a_090c;
const MJPG: u32 = 0x4750_4a4d;
const CAPTURE: u32 = 1; // V4L2_BUF_TYPE_VIDEO_CAPTURE
const MMAP: u32 = 1; // V4L2_MEMORY_MMAP
const FLAG_ERROR: u32 = 0x40;

pub struct Opt {
    pub width: u32,
    pub height: u32,
    pub warmup: Duration,
    /// 0 이상이면 자동 초점을 끄고 이 값으로 고정, 음수면 자동 초점
    pub focus: i32,
}

pub struct Frame {
    pub jpeg: Vec<u8>,
    pub notes: Vec<String>,
}

fn put(b: &mut [u8], at: usize, v: u32) {
    b[at..at + 4].copy_from_slice(&v.to_le_bytes());
}
fn get(b: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]])
}

/// 커널이 8바이트 정렬을 기대하므로 u64 배열 위에 바이트를 얹는다.
#[repr(C, align(8))]
struct Raw<const N: usize>([u8; N]);

fn ioctl<const N: usize>(fd: &OwnedFd, req: u32, arg: &mut Raw<N>) -> io::Result<()> {
    loop {
        // SAFETY: 요청 번호에 든 구조체 크기와 N 이 같은 것만 부른다.
        let r = unsafe { libc::ioctl(fd.as_raw_fd(), req as _, arg.0.as_mut_ptr()) };
        if r >= 0 {
            return Ok(());
        }
        let e = io::Error::last_os_error();
        if e.kind() != io::ErrorKind::Interrupted {
            return Err(e);
        }
    }
}

fn open(path: &Path) -> Result<OwnedFd, String> {
    let c = CString::new(path.to_string_lossy().as_bytes()).map_err(|_| "장치 경로가 이상합니다".to_string())?;
    // SAFETY: c 는 0 으로 끝나는 문자열이고, 돌려받은 fd 는 바로 OwnedFd 가 맡는다.
    let fd = unsafe { libc::open(c.as_ptr(), libc::O_RDWR | libc::O_NONBLOCK | libc::O_CLOEXEC) };
    if fd < 0 {
        let e = io::Error::last_os_error();
        return Err(match e.raw_os_error() {
            Some(libc::ENOENT) | Some(libc::ENODEV) | Some(libc::ENXIO) => format!("카메라가 없습니다. USB 선을 확인하십시오 ({})", path.display()),
            Some(libc::EACCES) => format!("카메라를 열 권한이 없습니다. 실행 계정을 video 그룹에 넣으십시오 ({})", path.display()),
            _ => format!("카메라를 열지 못했습니다: {e} ({})", path.display()),
        });
    }
    Ok(unsafe { OwnedFd::from_raw_fd(fd) })
}

struct Map {
    p: *mut libc::c_void,
    len: usize,
}
impl Drop for Map {
    fn drop(&mut self) {
        // SAFETY: mmap 이 준 주소와 길이 그대로다.
        unsafe { libc::munmap(self.p, self.len) };
    }
}

struct Streaming<'a>(&'a OwnedFd);
impl Drop for Streaming<'_> {
    fn drop(&mut self) {
        let mut t = Raw([0u8; 4]);
        put(&mut t.0, 0, CAPTURE);
        let _ = ioctl(self.0, STREAMOFF, &mut t);
    }
}

fn set_ctrl(fd: &OwnedFd, id: u32, val: i32) -> io::Result<()> {
    let mut c = Raw([0u8; 8]);
    put(&mut c.0, 0, id);
    put(&mut c.0, 4, val as u32);
    ioctl(fd, S_CTRL, &mut c)
}

fn buf(index: u32) -> Raw<88> {
    let mut b = Raw([0u8; 88]);
    put(&mut b.0, 0, index);
    put(&mut b.0, 4, CAPTURE);
    put(&mut b.0, 60, MMAP);
    b
}

/// 카메라 이름과 영상 입력 여부
fn caps(fd: &OwnedFd) -> io::Result<(String, bool)> {
    let mut c = Raw([0u8; 104]);
    ioctl(fd, QUERYCAP, &mut c)?;
    let card = c.0[16..48].split(|&x| x == 0).next().unwrap_or(&[]);
    let all = get(&c.0, 84);
    let dev = if all & 0x8000_0000 != 0 { get(&c.0, 88) } else { all };
    Ok((String::from_utf8_lossy(card).into_owned(), dev & 1 != 0 && dev & 0x0400_0000 != 0))
}

/// 꽂힌 카메라 목록: (USB 자리 기준 경로, 이름)
pub fn list() -> Vec<(PathBuf, String)> {
    let mut v = vec![];
    if let Ok(rd) = std::fs::read_dir("/dev/v4l/by-path") {
        for p in rd.flatten().map(|e| e.path()) {
            let name = p.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            // 커널 판에 따라 같은 자리가 usb-, usbv2- 두 이름으로 나온다.
            if name.contains("usbv2-") || name.contains("usbv3-") {
                continue;
            }
            if let Ok((card, true)) = open(&p).and_then(|fd| caps(&fd).map_err(|e| e.to_string())) {
                v.push((p, card));
            }
        }
    }
    v.sort();
    v
}

pub fn grab(path: &Path, o: &Opt) -> Result<Frame, String> {
    let fd = open(path)?;
    let (_, ok) = caps(&fd).map_err(|e| format!("카메라 정보를 읽지 못했습니다: {e}"))?;
    if !ok {
        return Err(format!("영상 입력 장치가 아닙니다 ({})", path.display()));
    }
    let mut notes = vec![];

    let mut f = Raw([0u8; 208]);
    put(&mut f.0, 0, CAPTURE);
    put(&mut f.0, 8, o.width);
    put(&mut f.0, 12, o.height);
    put(&mut f.0, 16, MJPG);
    ioctl(&fd, S_FMT, &mut f).map_err(|e| match e.raw_os_error() {
        Some(libc::EBUSY) => "다른 프로그램이 카메라를 쓰고 있습니다".to_string(),
        _ => format!("해상도를 정하지 못했습니다: {e}"),
    })?;
    if get(&f.0, 16) != MJPG {
        return Err("이 카메라는 MJPEG 를 주지 않습니다. MJPEG 가 되는 카메라가 필요합니다".into());
    }
    let (w, h) = (get(&f.0, 8), get(&f.0, 12));
    if (w, h) != (o.width, o.height) {
        notes.push(format!("설정한 {}x{} 대신 {w}x{h} 로 찍음", o.width, o.height));
    }

    let mut r = Raw([0u8; 20]);
    put(&mut r.0, 0, 4);
    put(&mut r.0, 4, CAPTURE);
    put(&mut r.0, 8, MMAP);
    ioctl(&fd, REQBUFS, &mut r).map_err(|e| format!("영상 메모리를 받지 못했습니다: {e}"))?;
    let n = get(&r.0, 0);
    if n == 0 {
        return Err("영상 메모리를 받지 못했습니다".into());
    }
    let mut maps = vec![];
    for i in 0..n {
        let mut b = buf(i);
        ioctl(&fd, QUERYBUF, &mut b).map_err(|e| format!("영상 메모리 조회 실패: {e}"))?;
        let (off, len) = (get(&b.0, 64), get(&b.0, 72) as usize);
        // SAFETY: 커널이 알려 준 위치와 길이로만 잡는다.
        let p = unsafe { libc::mmap(std::ptr::null_mut(), len, libc::PROT_READ | libc::PROT_WRITE, libc::MAP_SHARED, fd.as_raw_fd(), off as _) };
        if p == libc::MAP_FAILED {
            return Err(format!("영상 메모리 연결 실패: {}", io::Error::last_os_error()));
        }
        maps.push(Map { p, len });
        ioctl(&fd, QBUF, &mut buf(i)).map_err(|e| format!("영상 메모리 등록 실패: {e}"))?;
    }

    let mut t = Raw([0u8; 4]);
    put(&mut t.0, 0, CAPTURE);
    ioctl(&fd, STREAMON, &mut t).map_err(|e| match e.raw_os_error() {
        Some(libc::ENOSPC) => "USB 대역이 모자랍니다. 카메라를 다른 USB 자리에 꽂거나 해상도를 낮추십시오".to_string(),
        _ => format!("촬영을 시작하지 못했습니다: {e}"),
    })?;
    let _stream = Streaming(&fd);

    // 조절 항목은 기종마다 다르다. 못 하는 항목은 넘어가고, 초점 고정 실패만 알린다.
    let _ = set_ctrl(&fd, CID_POWER_LINE, 2); // 60 Hz 조명 깜빡임
    let _ = set_ctrl(&fd, CID_EXPOSURE_PRIORITY, 0); // 어두워도 프레임을 늦추지 않기
    if o.focus >= 0 {
        let auto_off = set_ctrl(&fd, CID_FOCUS_AUTO, 0);
        if let Err(e) = set_ctrl(&fd, CID_FOCUS_ABSOLUTE, o.focus) {
            // 둘 다 없는 카메라는 고정 초점이므로 정상이다.
            if auto_off.is_ok() {
                notes.push(format!("초점 고정 실패: {e}"));
            }
        }
    } else {
        let _ = set_ctrl(&fd, CID_FOCUS_AUTO, 1);
    }

    let t0 = Instant::now();
    let limit = o.warmup + Duration::from_millis(3000);
    let mut bad = 0;
    loop {
        let left = limit.checked_sub(t0.elapsed()).ok_or_else(|| {
            if bad > 0 { format!("깨진 영상만 들어옵니다({bad}장). USB 선과 연장선을 확인하십시오") } else { "카메라가 영상을 보내지 않습니다".to_string() }
        })?;
        let mut p = libc::pollfd { fd: fd.as_raw_fd(), events: libc::POLLIN, revents: 0 };
        // SAFETY: pollfd 한 개를 넘긴다.
        let r = unsafe { libc::poll(&mut p, 1, left.as_millis().clamp(1, 1000) as i32) };
        if r < 0 && io::Error::last_os_error().kind() != io::ErrorKind::Interrupted {
            return Err(format!("영상 대기 실패: {}", io::Error::last_os_error()));
        }
        if r <= 0 {
            continue;
        }
        let mut b = buf(0);
        if let Err(e) = ioctl(&fd, DQBUF, &mut b) {
            if e.kind() == io::ErrorKind::WouldBlock {
                std::thread::sleep(Duration::from_millis(2));
                continue;
            }
            return Err(match e.raw_os_error() {
                Some(libc::ENODEV) => "찍는 중에 카메라가 빠졌습니다. USB 선을 확인하십시오".to_string(),
                _ => format!("영상을 받지 못했습니다: {e}"),
            });
        }
        let (i, used, flags) = (get(&b.0, 0), get(&b.0, 8) as usize, get(&b.0, 12));
        let m = maps.get(i as usize).ok_or("영상 번호가 이상합니다")?;
        if t0.elapsed() >= o.warmup {
            // SAFETY: 꺼낸 동안 커널은 이 메모리에 쓰지 않는다. 길이는 잡은 크기로 자른다.
            let s = unsafe { std::slice::from_raw_parts(m.p as *const u8, used.min(m.len)) };
            if flags & FLAG_ERROR == 0 {
                if let Some(jpeg) = crate::pic::whole_jpeg(s) {
                    return Ok(Frame { jpeg, notes });
                }
            }
            bad += 1;
        }
        ioctl(&fd, QBUF, &mut buf(i)).map_err(|e| format!("영상 메모리 등록 실패: {e}"))?;
    }
}
