//! Downloader over HTTPS with ureq; archives are unpacked here, because the tar.exe of some Windows PCs can't read
//! .tar.bz2 (DUB-86).

use letsdubit_core::ports::Downloader;
use std::io::{self, Read, Write};
use std::path::Path;
use std::time::Duration;

pub struct Http;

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
        std::fs::File::open(archive)
            .and_then(|f| tar::Archive::new(bzip2::read::MultiBzDecoder::new(f)).unpack(dir))
            .map_err(|e| io::Error::new(e.kind(), format!("can't unpack {}: {e}", archive.display())))
    }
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
