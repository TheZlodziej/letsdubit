//! Downloader over HTTPS with ureq; archives are unpacked by the system's tar
//! (Windows 10 and later ship bsdtar, which also reads .zip and .tar.bz2).

use letsdubit_core::ports::Downloader;
use std::io::{self, Read, Write};
use std::path::Path;
use std::process::Command;

pub struct Http;

fn tar() -> Command {
    match std::env::var_os("SystemRoot") {
        Some(root) if cfg!(windows) => Command::new(Path::new(&root).join("System32").join("tar.exe")),
        _ => Command::new("tar"),
    }
}

impl Downloader for Http {
    fn fetch(&self, url: &str, out: &Path, progress: &mut dyn FnMut(u64, u64) -> bool) -> io::Result<()> {
        let r = ureq::get(url).call().map_err(|e| io::Error::other(format!("can't download {url}: {e}")))?;
        let total = r.header("Content-Length").and_then(|n| n.parse().ok()).unwrap_or(0);
        let mut body = r.into_reader();
        let mut file = std::fs::File::create(out)?;
        let mut buf = vec![0; 256 * 1024];
        let mut done = 0;
        if !progress(0, total) {
            return Err(io::ErrorKind::Interrupted.into());
        }
        loop {
            let n = body.read(&mut buf)?;
            if n == 0 {
                break;
            }
            file.write_all(&buf[..n])?;
            done += n as u64;
            if !progress(done, total) {
                return Err(io::ErrorKind::Interrupted.into());
            }
        }
        if total > 0 && done != total {
            return Err(io::Error::new(io::ErrorKind::UnexpectedEof, format!("the download ended at {done} of {total} bytes")));
        }
        file.sync_all()
    }

    fn unpack(&self, archive: &Path, dir: &Path) -> io::Result<()> {
        let out = tar().arg("-xf").arg(archive).arg("-C").arg(dir).output()?;
        if out.status.success() {
            Ok(())
        } else {
            Err(io::Error::other(format!("can't unpack {}: {}", archive.display(), String::from_utf8_lossy(&out.stderr).trim())))
        }
    }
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

    #[test]
    fn fetch_stops_when_asked() {
        let d = scratch("stop");
        let e = Http.fetch(&serve(b"hello"), &d.join("f"), &mut |_, _| false).unwrap_err();
        assert_eq!(e.kind(), io::ErrorKind::Interrupted);
    }

    #[test]
    fn unpack_uses_the_system_tar() {
        let d = scratch("tar");
        std::fs::create_dir_all(d.join("in/model")).unwrap();
        std::fs::write(d.join("in/model/model.onnx"), b"m").unwrap();
        let made = tar().arg("-cjf").arg(d.join("a.tar.bz2")).arg("-C").arg(d.join("in")).arg("model").status().unwrap();
        assert!(made.success());
        std::fs::create_dir_all(d.join("out")).unwrap();
        Http.unpack(&d.join("a.tar.bz2"), &d.join("out")).unwrap();
        assert_eq!(std::fs::read(d.join("out/model/model.onnx")).unwrap(), b"m");
        assert!(Http.unpack(&d.join("missing.tar"), &d.join("out")).is_err());
    }
}
