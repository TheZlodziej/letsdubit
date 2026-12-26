//! Answers `asset://` on macOS instead of Tauri, with the same files allowed. Tauri gives at most 1,000 KB at a time, and
//! AVFoundation, which plays the web view's videos there, gives up on a video when a table of its index that it asks for
//! doesn't come whole: from about an hour and a half on, one is longer than that (DUB-178). Here nothing asked for in the
//! index is cut, and all else comes in pieces as before.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::Path;
use tauri::http::{header, Request, Response, StatusCode};
use tauri::path::SafePathBuf;
use tauri::utils::mime_type::MimeType;
use tauri::{AppHandle, Manager, Runtime, UriSchemeResponder};

/// The most one answer holds, as in Tauri.
const PIECE: u64 = 1000 * 1024;
/// The most of an index one answer holds: over 8 hours of video at 60 pictures a second. A damaged file can claim any size.
const LONGEST_INDEX: u64 = 64 * 1024 * 1024;

pub fn answer<R: Runtime>(app: &AppHandle<R>, request: Request<Vec<u8>>, responder: UriSchemeResponder) {
    let scope = app.asset_protocol_scope();
    let page = match app.config().build.dev_url.as_ref().filter(|_| tauri::is_dev()) {
        Some(dev) => dev.origin().ascii_serialization(),
        None => "tauri://localhost".into(),
    };
    tauri::async_runtime::spawn_blocking(move || responder.respond(respond(&request, &page, |path| scope.is_allowed(path))));
}

fn respond(request: &Request<Vec<u8>>, page: &str, allowed: impl Fn(&Path) -> bool) -> Response<Vec<u8>> {
    let path = request.uri().path();
    let path = percent_encoding::percent_decode_str(path.strip_prefix('/').unwrap_or(path)).decode_utf8_lossy();
    let mut answer = match SafePathBuf::new(path.as_ref().into()) {
        Ok(file) if allowed(file.as_ref()) => read(request, file.as_ref()).unwrap_or_else(|e| {
            empty(if e.kind() == io::ErrorKind::NotFound { StatusCode::NOT_FOUND } else { StatusCode::INTERNAL_SERVER_ERROR })
        }),
        _ => empty(StatusCode::FORBIDDEN),
    };
    if let Ok(page) = page.parse() {
        answer.headers_mut().insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, page);
    }
    answer
}

fn empty(status: StatusCode) -> Response<Vec<u8>> {
    let mut answer = Response::new(Vec::new());
    *answer.status_mut() = status;
    answer
}

fn read(request: &Request<Vec<u8>>, path: &Path) -> io::Result<Response<Vec<u8>>> {
    let mut file = File::open(path)?;
    let len = file.metadata()?.len();
    let kind = MimeType::parse(&bytes(&mut file, 0, len.min(8192))?, &path.to_string_lossy());
    let answer = Response::builder().header(header::CONTENT_TYPE, kind).header(header::ACCEPT_RANGES, "bytes");
    let answer = match request.headers().get(header::RANGE).and_then(|r| r.to_str().ok()) {
        Some(range) => match asked(range, len) {
            Some((from, to)) => {
                let to = to.min(piece_end(&mut file, from, len)?);
                answer
                    .status(StatusCode::PARTIAL_CONTENT)
                    .header(header::ACCESS_CONTROL_EXPOSE_HEADERS, "content-range")
                    .header(header::CONTENT_RANGE, format!("bytes {from}-{}/{len}", to - 1))
                    .header(header::CONTENT_LENGTH, to - from)
                    .body(bytes(&mut file, from, to - from)?)
            }
            None => answer.status(StatusCode::RANGE_NOT_SATISFIABLE).header(header::CONTENT_RANGE, format!("bytes */{len}")).body(Vec::new()),
        },
        None => {
            let body = if request.method() == "HEAD" { Vec::new() } else { bytes(&mut file, 0, len)? };
            answer.header(header::CONTENT_LENGTH, len).body(body)
        }
    };
    answer.map_err(io::Error::other)
}

fn bytes(file: &mut File, from: u64, count: u64) -> io::Result<Vec<u8>> {
    file.seek(SeekFrom::Start(from))?;
    let mut read = vec![0; count as usize];
    file.read_exact(&mut read)?;
    Ok(read)
}

/// The bytes a Range header asks for, as from and up to. Of several ranges, the first.
fn asked(range: &str, len: u64) -> Option<(u64, u64)> {
    let (from, to) = range.strip_prefix("bytes=")?.split(',').next()?.trim().split_once('-')?;
    let (from, to) = match (from, to) {
        ("", last) => (len.saturating_sub(last.parse().ok()?), len),
        (from, "") => (from.parse().ok()?, len),
        (from, to) => (from.parse().ok()?, to.parse::<u64>().ok()?.saturating_add(1).min(len)),
    };
    (from < to).then_some((from, to))
}

/// Where an answer that starts at `from` ends at the latest: a piece on, or at the index's end when that is inside it.
fn piece_end(file: &mut File, from: u64, len: u64) -> io::Result<u64> {
    let end = from + PIECE;
    Ok(match index(file, len)? {
        Some((starts, ends)) if starts < end && end < ends => ends.min(from + LONGEST_INDEX),
        _ => end,
    })
}

/// Where an mp4's index (its `moov` box) starts and ends; None in a file without one.
fn index(file: &mut File, len: u64) -> io::Result<Option<(u64, u64)>> {
    let mut at = 0;
    // The index is among the first few boxes, or right after the picture and sound.
    for _ in 0..16 {
        if at + 16 > len {
            break;
        }
        let head = bytes(file, at, 16)?;
        let number = |b: &[u8]| b.iter().fold(0, |n, b| n << 8 | u64::from(*b));
        let size = match number(&head[..4]) {
            0 => len - at,
            1 => number(&head[8..]),
            size => size,
        };
        let Some(end) = at.checked_add(size).filter(|end| size >= 8 && *end <= len) else { break };
        if &head[4..8] == b"moov" {
            return Ok(Some((at, end)));
        }
        at = end;
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    const MB: usize = 1024 * 1024;

    /// A file of its own for each test, gone after it.
    struct Temp(PathBuf);
    impl Temp {
        fn new(name: &str, content: &[u8]) -> Self {
            let path = std::env::temp_dir().join(format!("letsdubit-own-files-{}-{name}", std::process::id()));
            std::fs::write(&path, content).unwrap();
            Self(path)
        }
        fn get(&self, range: Option<&str>) -> Response<Vec<u8>> {
            respond(&ask(&self.0, range), "tauri://localhost", |p| p == self.0)
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }

    fn ask(path: &Path, range: Option<&str>) -> Request<Vec<u8>> {
        // As convertFileSrc writes it: the whole path is one encoded name.
        let name = percent_encoding::utf8_percent_encode(path.to_str().unwrap(), percent_encoding::NON_ALPHANUMERIC);
        let request = Request::builder().uri(format!("asset://localhost/{name}?t=1"));
        match range {
            Some(range) => request.header("range", range),
            None => request,
        }
        .body(Vec::new())
        .unwrap()
    }

    fn part(name: &[u8; 4], size: usize) -> Vec<u8> {
        let mut b = (size as u32).to_be_bytes().to_vec();
        b.extend(name);
        b.resize(size, name[0]);
        b
    }
    fn video(parts: &[(&[u8; 4], usize)]) -> Vec<u8> {
        parts.iter().flat_map(|(name, size)| part(name, *size)).collect()
    }
    fn header(answer: &Response<Vec<u8>>, name: &str) -> String {
        answer.headers().get(name).map(|v| v.to_str().unwrap().to_string()).unwrap_or_default()
    }

    #[test]
    fn a_long_videos_index_comes_in_one_answer() {
        let content = video(&[(b"ftyp", 32), (b"moov", 7 * MB), (b"mdat", 9 * MB)]);
        let file = Temp::new("long.mp4", &content);
        let index_end = 32 + 7 * MB;
        for (range, from, to) in [
            ("bytes=0-", 0, index_end),
            (&*format!("bytes=0-{}", content.len() - 1), 0, index_end),
            (&*format!("bytes=32-{}", index_end - 1), 32, index_end),
            ("bytes=3000000-", 3_000_000, index_end),
            // No more than asked for.
            ("bytes=0-1", 0, 2),
            ("bytes=32-2000031", 32, 2_000_032),
            // The picture and sound in pieces.
            (&*format!("bytes={index_end}-"), index_end, index_end + PIECE as usize),
        ] {
            let answer = file.get(Some(range));
            assert_eq!(answer.status(), StatusCode::PARTIAL_CONTENT, "{range}");
            assert_eq!(header(&answer, "content-range"), format!("bytes {from}-{}/{}", to - 1, content.len()), "{range}");
            assert_eq!(header(&answer, "content-length"), (to - from).to_string(), "{range}");
            assert!(answer.body() == &content[from..to], "{range}");
        }
    }

    #[test]
    fn an_index_after_the_picture_comes_whole_too() {
        let content = video(&[(b"ftyp", 32), (b"mdat", 3 * MB), (b"moov", 2 * MB)]);
        let file = Temp::new("last.mp4", &content);
        assert_eq!(file.get(Some("bytes=0-")).body().len() as u64, PIECE);
        assert_eq!(file.get(Some(&format!("bytes={}-", 32 + 3 * MB))).body().len(), 2 * MB);
    }

    #[test]
    fn a_file_without_an_index_comes_in_pieces() {
        let zeros = vec![0; 3 * MB];
        // Says it's bigger than the file; boxes with no size of their own.
        let (mut big, mut tiny) = (video(&[(b"ftyp", 32), (b"moov", 3 * MB)]), vec![0; 3 * MB]);
        big[32..36].copy_from_slice(&[0xff; 4]);
        tiny[3] = 2;
        for (name, content) in [("zeros", &zeros), ("big", &big), ("tiny", &tiny)] {
            let answer = Temp::new(name, content).get(Some("bytes=0-"));
            assert_eq!(answer.body().len() as u64, PIECE, "{name}");
        }
    }

    #[test]
    fn answers_as_tauri_does() {
        let file = Temp::new("small é#%.wav", b"RIFF0123WAVE");
        let whole = file.get(None);
        assert_eq!((whole.status(), whole.body().as_slice()), (StatusCode::OK, &b"RIFF0123WAVE"[..]));
        assert_eq!(header(&whole, "access-control-allow-origin"), "tauri://localhost");
        assert_eq!(file.get(Some("bytes=-4")).body(), b"WAVE");
        assert_eq!(file.get(Some("bytes=4-99")).body(), b"0123WAVE");
        for wrong in ["bytes=12-", "bytes=5-4", "bytes=-0", "bytes=x-", "lines=0-1", "bytes=0"] {
            let answer = file.get(Some(wrong));
            assert_eq!((answer.status(), header(&answer, "content-range")), (StatusCode::RANGE_NOT_SATISFIABLE, "bytes */12".into()), "{wrong}");
        }
    }

    #[test]
    fn gives_only_the_files_the_app_allows() {
        let file = Temp::new("other.mp4", b"secret");
        let refused = respond(&ask(&file.0, None), "tauri://localhost", |_| false);
        assert_eq!((refused.status(), refused.body().len()), (StatusCode::FORBIDDEN, 0));
        // Out of an allowed folder.
        let out = file.0.parent().unwrap().join("allowed").join("..").join(file.0.file_name().unwrap());
        assert_eq!(respond(&ask(&out, None), "tauri://localhost", |_| true).status(), StatusCode::FORBIDDEN);
        let gone = file.0.with_extension("gone");
        assert_eq!(respond(&ask(&gone, None), "tauri://localhost", |_| true).status(), StatusCode::NOT_FOUND);
    }
}
