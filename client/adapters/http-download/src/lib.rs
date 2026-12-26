//! Downloader over HTTPS with ureq; archives are unpacked here, because the tar.exe of some Windows PCs can't read
//! .tar.bz2 (DUB-86).

use letsdubit_core::ports::Downloader;
use std::io::{self, Read, Write};
use std::path::Path;
use std::sync::mpsc;
use std::time::{Duration, Instant};

pub struct Http;

/// A connection with nothing to say for this long is dead.
const SILENCE: Duration = Duration::from_secs(30);

impl Downloader for Http {
    fn fetch(&self, url: &str, out: &Path, progress: &mut dyn FnMut(u64, u64) -> bool) -> io::Result<()> {
        fetch(url, out, SILENCE, progress)
    }

    fn unpack(&self, archive: &Path, dir: &Path) -> io::Result<()> {
        std::fs::File::open(archive)
            .and_then(|f| tar::Archive::new(bzip2::read::MultiBzDecoder::new(f)).unpack(dir))
            .map_err(|e| io::Error::new(e.kind(), format!("can't unpack {}: {e}", archive.display())))
    }
}

const LOST: &str = "the connection was lost";

/// What went wrong in a few plain words: ureq's own have the whole address in them, which filled the line (DUB-177).
fn why(e: &ureq::Error) -> String {
    match e {
        ureq::Error::Status(code, _) => format!("the server answered with error {code}"),
        ureq::Error::Transport(t) => match t.kind() {
            ureq::ErrorKind::Dns | ureq::ErrorKind::ConnectionFailed | ureq::ErrorKind::ProxyConnect => "can't reach the server".into(),
            ureq::ErrorKind::Io => LOST.into(),
            other => format!("the server can't be used ({other})"),
        },
    }
}

/// What the connection gives.
enum Got {
    Length(u64),
    Bytes(Vec<u8>),
}

/// Reads `url`, handing on what comes; ends when nobody takes it.
fn read(url: &str, silence: Duration, to: &mpsc::SyncSender<io::Result<Got>>) -> io::Result<()> {
    // `fetch` gives up first; this only ends the thread.
    let agent = ureq::AgentBuilder::new().timeout_connect(silence * 2).timeout_read(silence * 2).build();
    let r = agent.get(url).call().map_err(|e| io::Error::other(why(&e)))?;
    let mut going = to.send(Ok(Got::Length(r.header("Content-Length").and_then(|n| n.parse().ok()).unwrap_or(0)))).is_ok();
    let mut body = r.into_reader();
    let mut buf = vec![0; 256 * 1024];
    while going {
        match body.read(&mut buf).map_err(|e| io::Error::new(e.kind(), LOST))? {
            0 => break,
            n => going = to.send(Ok(Got::Bytes(buf[..n].to_vec()))).is_ok(),
        }
    }
    Ok(())
}

/// The connection is read on a thread of its own, so a Stop doesn't wait for it, and `silence` without a byte ends it
/// (DUB-149: a dead connection was waited for forever, and Stop with it).
fn fetch(url: &str, out: &Path, silence: Duration, progress: &mut dyn FnMut(u64, u64) -> bool) -> io::Result<()> {
    let (to, from) = mpsc::sync_channel(4);
    let address = url.to_string();
    std::thread::spawn(move || {
        if let Err(e) = read(&address, silence, &to) {
            let _ = to.send(Err(e));
        }
    });
    let mut file = std::fs::File::create(out)?;
    let (mut done, mut total) = (0, 0);
    let mut heard = Instant::now();
    loop {
        if !progress(done, total) {
            return Err(io::ErrorKind::Interrupted.into());
        }
        match from.recv_timeout(Duration::from_millis(100)) {
            Ok(got) => {
                heard = Instant::now();
                match got? {
                    Got::Length(n) => total = n,
                    Got::Bytes(bytes) => {
                        file.write_all(&bytes)?;
                        done += bytes.len() as u64;
                    }
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) if heard.elapsed() < silence => {}
            Err(mpsc::RecvTimeoutError::Timeout) => {
                return Err(io::Error::new(io::ErrorKind::TimedOut, LOST));
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }
    if total > 0 && done != total {
        return Err(io::Error::new(io::ErrorKind::UnexpectedEof, format!("the download ended at {done} of {total} bytes")));
    }
    file.sync_all()
}

/// A small text answer, all of it within `limit`.
pub fn text(url: &str, limit: Duration) -> io::Result<String> {
    let r = ureq::get(url).timeout(limit).call().map_err(|e| io::Error::other(format!("can't read {url}: {e}")))?;
    r.into_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    /// Serves `body` once on a local port and returns its address.
    fn serve(body: &'static [u8]) -> String {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let mut req = [0; 1024];
            let _ = s.read(&mut req);
            let _ = write!(s, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
            let _ = s.write_all(body);
        });
        format!("http://{addr}/file")
    }

    fn scratch(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("letsdubit-http-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn text_is_the_whole_answer() {
        assert_eq!(text(&serve("Cześć".as_bytes()), Duration::from_secs(5)).unwrap(), "Cześć");
    }

    #[test]
    fn text_gives_up_on_a_server_that_never_answers() {
        let silent = TcpListener::bind("127.0.0.1:0").unwrap();
        let start = std::time::Instant::now();
        assert!(text(&format!("http://{}/", silent.local_addr().unwrap()), Duration::from_millis(200)).is_err());
        assert!(start.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn fetch_writes_the_body_and_reports_progress() {
        let d = scratch("fetch");
        let mut seen = vec![];
        Http.fetch(&serve(b"hello"), &d.join("f"), &mut |done, total| {
            seen.push((done, total));
            true
        })
        .unwrap();
        assert_eq!(std::fs::read(d.join("f")).unwrap(), b"hello");
        assert_eq!(seen.last(), Some(&(5, 5)));
    }

    /// Sends part of a file, then nothing more.
    fn dying() -> String {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let _ = s.read(&mut [0; 1024]);
            let _ = s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\nhello");
            std::thread::sleep(Duration::from_secs(20));
        });
        format!("http://{addr}/file")
    }

    /// Finding 135: it never ended.
    #[test]
    fn a_connection_that_dies_ends_the_download() {
        let start = Instant::now();
        let e = fetch(&dying(), &scratch("dies").join("f"), Duration::from_secs(1), &mut |_, _| true).unwrap_err();
        assert!(start.elapsed() < Duration::from_secs(8), "{:?}", start.elapsed());
        assert_eq!(e.to_string(), "the connection was lost");
    }

    /// Found on the Mac, 26 Dec: a refused connection showed the whole address twice, and why only after it.
    #[test]
    fn what_went_wrong_is_short_and_has_no_address() {
        // Nothing listens there any more.
        let refused = format!("http://{}/file", TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap());
        let answers = |answer: &'static [u8]| {
            let l = TcpListener::bind("127.0.0.1:0").unwrap();
            let addr = l.local_addr().unwrap();
            std::thread::spawn(move || {
                let (mut s, _) = l.accept().unwrap();
                let _ = s.read(&mut [0; 1024]);
                let _ = s.write_all(answer);
            });
            format!("http://{addr}/file")
        };
        let missing = answers(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        for (name, url, said) in [("refused", refused, "can't reach the server"), ("missing", missing, "the server answered with error 404")] {
            let e = Http.fetch(&url, &scratch(name).join("f"), &mut |_, _| true).unwrap_err();
            assert_eq!(e.to_string(), said);
        }
    }

    /// Finding 135: Stop did nothing.
    #[test]
    fn a_stop_doesnt_wait_for_the_connection() {
        let start = Instant::now();
        let e = Http.fetch(&dying(), &scratch("dies-stop").join("f"), &mut |_, _| start.elapsed() < Duration::from_millis(500)).unwrap_err();
        assert_eq!(e.kind(), io::ErrorKind::Interrupted);
        assert!(start.elapsed() < Duration::from_secs(8), "{:?}", start.elapsed());
    }

    #[test]
    fn fetch_stops_when_asked() {
        let d = scratch("stop");
        let e = Http.fetch(&serve(b"hello"), &d.join("f"), &mut |_, _| false).unwrap_err();
        assert_eq!(e.kind(), io::ErrorKind::Interrupted);
    }

    fn archive(path: &Path) {
        let mut tar = tar::Builder::new(bzip2::write::BzEncoder::new(std::fs::File::create(path).unwrap(), bzip2::Compression::best()));
        let mut header = tar::Header::new_gnu();
        header.set_size(1);
        header.set_mode(0o644);
        tar.append_data(&mut header, "model/model.onnx", &b"m"[..]).unwrap();
        tar.into_inner().unwrap().finish().unwrap();
    }

    #[test]
    fn unpack_writes_the_files_and_names_a_bad_archive() {
        let d = scratch("unpack");
        archive(&d.join("a.tar.bz2"));
        std::fs::create_dir(d.join("out")).unwrap();
        Http.unpack(&d.join("a.tar.bz2"), &d.join("out")).unwrap();
        assert_eq!(std::fs::read(d.join("out/model/model.onnx")).unwrap(), b"m");
        std::fs::write(d.join("bad.tar.bz2"), b"not an archive").unwrap();
        for bad in ["bad.tar.bz2", "missing.tar.bz2"] {
            let e = Http.unpack(&d.join(bad), &d.join("out")).unwrap_err();
            assert!(e.to_string().contains(bad), "{e}");
        }
    }

    /// Jakub, 22 Dec: "tar.exe: Error opening archive: Can't initialize filter; unable to run program "bzip2 -d"".
    /// Runs the test above again where no tar or bzip2 program can be found.
    #[test]
    fn unpack_needs_no_program_on_the_pc() {
        let none = scratch("no-programs");
        let out = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "tests::unpack_writes_the_files_and_names_a_bad_archive"])
            .env("PATH", &none)
            .env("SystemRoot", &none)
            .output()
            .unwrap();
        let said = String::from_utf8_lossy(&out.stdout);
        assert!(out.status.success() && said.contains("1 passed"), "{said}");
    }
}
