//! Downloads part of a linked video with the yt-dlp program.

use letsdubit_core::ports::{Frames, LinkInfo, Progress, VideoSource};
use std::ffi::OsString;
use std::io::{self, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;

pub struct YtDlp {
    exe: PathBuf,
    /// Deno, which yt-dlp needs to solve YouTube's JavaScript challenges.
    deno: Option<PathBuf>,
    /// The folder with ffmpeg and ffprobe, for cutting the part and joining sound and picture.
    ffmpeg_dir: Option<PathBuf>,
    /// Runs `yt-dlp -U` once and tries again when a download fails (the copy must be writable).
    update: bool,
    updated: AtomicBool,
}

/// Ends yt-dlp and what it started: FFmpeg, and on macOS the real yt-dlp, which the shipped file unpacks and starts
/// (DUB-90). No system ends a program's children with it.
fn kill_tree(child: &mut std::process::Child) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = Command::new("taskkill").args(["/T", "/F", "/PID", &child.id().to_string()]).creation_flags(0x0800_0000).stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
    // The whole group that `command` put it in.
    #[cfg(unix)]
    let _ = Command::new("kill").args(["-KILL", "--", &format!("-{}", child.id())]).stdout(Stdio::null()).stderr(Stdio::null()).status();
    let _ = child.kill();
    let _ = child.wait();
}

impl YtDlp {
    pub fn new(exe: impl Into<PathBuf>, deno: Option<PathBuf>, ffmpeg_dir: Option<PathBuf>, update: bool) -> Self {
        Self { exe: exe.into(), deno, ffmpeg_dir, update, updated: AtomicBool::new(false) }
    }

    fn command(&self) -> Command {
        let mut c = Command::new(&self.exe);
        c.stdin(Stdio::null());
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            c.process_group(0); // so that kill_tree can end what it started too
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        c
    }

    fn common(&self) -> Vec<OsString> {
        let mut a: Vec<OsString> = ["--no-playlist", "--no-warnings", "--ignore-config", "--no-cache-dir"].map(OsString::from).to_vec();
        if let Some(d) = &self.deno {
            a.push("--js-runtimes".into());
            let mut v = OsString::from("deno:");
            v.push(d);
            a.push(v);
        }
        if let Some(f) = &self.ffmpeg_dir {
            a.push("--ffmpeg-location".into());
            a.push(f.into());
        }
        a
    }

    /// Runs once; on a failure that wasn't a stop, updates yt-dlp (once per run of the app) and runs again.
    fn retrying<T>(&self, mut run: impl FnMut() -> io::Result<T>) -> io::Result<T> {
        match run() {
            Err(e) if e.kind() != io::ErrorKind::Interrupted && self.update && !self.updated.swap(true, Ordering::SeqCst) => {
                let ok = self.command().arg("-U").stdout(Stdio::null()).stderr(Stdio::null()).status().map(|s| s.success()).unwrap_or(false);
                if ok { run() } else { Err(e) }
            }
            r => r,
        }
    }

    fn look_once(&self, url: &str) -> io::Result<LinkInfo> {
        let out = self.command().args(self.common()).args(["--dump-single-json", "--skip-download", "--", url]).output()?;
        if !out.status.success() {
            return Err(io::Error::other(last_error(&String::from_utf8_lossy(&out.stderr))));
        }
        parse_info(&out.stdout)
    }

    fn fetch_once(&self, url: &str, from_ms: Option<u64>, to_ms: Option<u64>, max_height: Option<u32>, out: &Path, progress: &mut dyn FnMut(u8) -> bool) -> io::Result<()> {
        if let Some(dir) = out.parent() {
            std::fs::create_dir_all(dir)?;
        }
        // Written aside and renamed once complete: a download cut off by a crash is never taken
        // for a whole one (yt-dlp writes straight to its file with --no-part).
        let _ = std::fs::remove_file(out);
        clear(out);
        let part = &aside(out, "partial");
        let got = if from_ms.is_none() && to_ms.is_none() {
            self.download(url, None, None, max_height, part, progress).and_then(|()| self.check_picture(part, None))
        } else {
            let part_ms = to_ms.map(|t| t.saturating_sub(from_ms.unwrap_or(0)));
            part_or_whole(part_ms, &mut |how| match how {
                How::Direct => self.download(url, from_ms, to_ms, max_height, part, progress).and_then(|()| self.check_picture(part, part_ms)),
                How::WholeThenCut => {
                    let whole = aside(out, "whole");
                    self.download(url, None, None, max_height, &whole, progress)?;
                    self.cut(&whole, from_ms, to_ms, part)?;
                    let _ = std::fs::remove_file(&whole);
                    self.check_picture(part, part_ms)
                }
            })
        };
        let got = got.and_then(|()| std::fs::rename(part, out));
        if got.is_err() {
            clear(out);
        } else {
            progress(100);
        }
        got
    }

    /// FFmpeg or ffprobe, next to the app or on PATH.
    fn tool(&self, name: &str) -> Command {
        let mut c = Command::new(self.ffmpeg_dir.as_ref().map(|d| d.join(name)).unwrap_or_else(|| name.into()));
        c.stdin(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        c
    }

    fn cut(&self, whole: &Path, from_ms: Option<u64>, to_ms: Option<u64>, out: &Path) -> io::Result<()> {
        let done = self.tool("ffmpeg").args(cut_args(whole, from_ms, to_ms, out)).output()?;
        if done.status.success() {
            Ok(())
        } else {
            Err(io::Error::other(plain(&String::from_utf8_lossy(&done.stderr))))
        }
    }

    /// yt-dlp can report success for a file that lost its picture on the way.
    fn check_picture(&self, video: &Path, part_ms: Option<u64>) -> io::Result<()> {
        let seen = self.tool("ffprobe").args(["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration", "-of", "csv=p=0"]).arg(video).output()?;
        if picture_there(&String::from_utf8_lossy(&seen.stdout), part_ms) {
            Ok(())
        } else {
            Err(io::Error::other("the connection to YouTube broke off. Try again."))
        }
    }

    /// Runs yt-dlp once into `out`.
    fn download(&self, url: &str, from_ms: Option<u64>, to_ms: Option<u64>, max_height: Option<u32>, out: &Path, progress: &mut dyn FnMut(u8) -> bool) -> io::Result<()> {
        let mut child = self
            .command()
            .args(self.common())
            .args(fetch_args(url, from_ms, to_ms, max_height, out))
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        // Progress comes on stdout (yt-dlp) and stderr (FFmpeg, when cutting a part); read both.
        let (tx, rx) = mpsc::channel::<String>();
        for r in [child.stdout.take().map(|s| Box::new(s) as Box<dyn io::Read + Send>), child.stderr.take().map(|s| Box::new(s) as Box<dyn io::Read + Send>)].into_iter().flatten() {
            let tx = tx.clone();
            std::thread::spawn(move || {
                each_line(r, |line| { let _ = tx.send(line); });
            });
        }
        drop(tx);
        let part_ms = match (from_ms, to_ms) {
            (f, Some(t)) => Some(t - f.unwrap_or(0)),
            _ => None,
        };
        let mut failed = String::new();
        let mut shown = 0u8;
        if !progress(0) {
            kill_tree(&mut child);
            return Err(io::Error::new(io::ErrorKind::Interrupted, "stopped"));
        }
        loop {
            match rx.recv_timeout(std::time::Duration::from_millis(200)) {
                Ok(line) => {
                    if line.starts_with("ERROR:") {
                        failed = line.clone();
                    }
                    if let Some(p) = percent(&line, part_ms) {
                        // Never go back (sound and picture are downloaded one after the other).
                        shown = shown.max(p.min(99));
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
            if !progress(shown) {
                kill_tree(&mut child);
                return Err(io::Error::new(io::ErrorKind::Interrupted, "stopped"));
            }
        }
        let status = child.wait()?;
        if !status.success() || !out.exists() {
            return Err(io::Error::other(last_error(&failed)));
        }
        Ok(())
    }
}

/// Hands on each line as soon as it ends: yt-dlp ends its lines with \n, FFmpeg its progress with \r (DUB-124: a
/// download stayed at 0% until it was over).
fn each_line(from: impl Read, mut say: impl FnMut(String)) {
    let mut line = vec![];
    let mut say = |line: &mut Vec<u8>| {
        if !line.is_empty() {
            say(String::from_utf8_lossy(line).trim().to_string());
            line.clear();
        }
    };
    for byte in BufReader::new(from).bytes().map_while(Result::ok) {
        if byte == b'\r' || byte == b'\n' { say(&mut line) } else { line.push(byte) }
    }
    say(&mut line);
}

impl VideoSource for YtDlp {
    fn look(&self, url: &str) -> io::Result<LinkInfo> {
        self.retrying(|| self.look_once(url))
    }
    fn fetch(&self, url: &str, from_ms: Option<u64>, to_ms: Option<u64>, max_height: Option<u32>, out: &Path, progress: Progress) -> io::Result<()> {
        self.retrying(|| self.fetch_once(url, from_ms, to_ms, max_height, out, progress))
    }
}

/// "12.5" for 12 500 ms.
fn secs(ms: u64) -> String {
    let s = format!("{}.{:03}", ms / 1000, ms % 1000);
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

/// The longest part taken straight from the network. FFmpeg does that, and on a long part it loses
/// YouTube's connection; yt-dlp's own downloader goes on where it stopped, but only gets whole videos.
const DIRECT_MAX_MS: u64 = 120_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum How {
    Direct,
    WholeThenCut,
}

/// Gets a part: a short one directly, a long one (or one to the end, `None`) and a short one that
/// failed by downloading the whole video and cutting it.
fn part_or_whole(part_ms: Option<u64>, get: &mut dyn FnMut(How) -> io::Result<()>) -> io::Result<()> {
    if part_ms.is_some_and(|ms| ms <= DIRECT_MAX_MS) {
        match get(How::Direct) {
            Err(e) if e.kind() != io::ErrorKind::Interrupted => {}
            done => return done,
        }
    }
    get(How::WholeThenCut)
}

/// Whether ffprobe's length of the picture (nothing when there is none) covers the part.
fn picture_there(probed: &str, part_ms: Option<u64>) -> bool {
    let Some(line) = probed.lines().map(str::trim).find(|l| !l.is_empty()) else { return false };
    match (line.trim_end_matches(',').parse::<f64>(), part_ms) {
        // 2 s of slack: the last picture can end before the sound does.
        (Ok(secs), Some(ms)) => secs * 1000.0 + 2000.0 >= ms as f64,
        _ => true,
    }
}

/// FFmpeg's arguments for cutting a part without converting it.
fn cut_args(whole: &Path, from_ms: Option<u64>, to_ms: Option<u64>, out: &Path) -> Vec<OsString> {
    let mut a: Vec<OsString> = ["-y", "-v", "error", "-ss"].map(OsString::from).to_vec();
    a.push(secs(from_ms.unwrap_or(0)).into());
    if let Some(t) = to_ms {
        a.extend(["-to".into(), secs(t).into()]);
    }
    a.extend(["-i".into(), whole.into()]);
    a.extend(["-map", "0:v:0", "-map", "0:a:0?", "-c", "copy"].map(OsString::from));
    a.push(out.into());
    a
}

/// A file beside the download while it's being made: "p/download.mp4" gives "p/download.partial.mp4".
fn aside(out: &Path, what: &str) -> PathBuf {
    let stem = out.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let ext = out.extension().map(|e| e.to_string_lossy().into_owned()).unwrap_or_else(|| "mp4".into());
    out.with_file_name(format!("{stem}.{what}.{ext}"))
}

/// Deletes the files an unfinished download left beside `out` (yt-dlp keeps picture and sound apart until the end).
fn clear(out: &Path) {
    let stem = out.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let Some(Ok(files)) = out.parent().map(std::fs::read_dir) else { return };
    for f in files.flatten() {
        let name = f.file_name().to_string_lossy().into_owned();
        if ["partial", "whole"].iter().any(|w| name.starts_with(&format!("{stem}.{w}."))) {
            let _ = std::fs::remove_file(f.path());
        }
    }
}

/// The yt-dlp format for a quality: the best picture up to that height with the best sound
/// (or one file with both), else whatever it has.
fn format(max_height: Option<u32>) -> String {
    match max_height {
        Some(h) => format!("bv*[height<={h}]+ba/b[height<={h}]/b"),
        None => "bv*+ba/b".into(),
    }
}

/// The same for a part taken straight from the network: plain https only, as FFmpeg can't keep a streamed (m3u8) one going.
fn direct_format(max_height: Option<u32>) -> String {
    let h = max_height.map(|h| format!("[height<={h}]")).unwrap_or_default();
    format!("bv*{h}[protocol^=http]+ba[protocol^=http]/b{h}[protocol^=http]")
}

/// The arguments for one download: at most `max_height` high, as MP4, only the part asked for.
fn fetch_args(url: &str, from_ms: Option<u64>, to_ms: Option<u64>, max_height: Option<u32>, out: &Path) -> Vec<OsString> {
    let mut a: Vec<OsString> = vec!["-f".into(), if from_ms.is_some() || to_ms.is_some() { direct_format(max_height) } else { format(max_height) }.into()];
    a.extend([
        "--merge-output-format", "mp4",
        "--remux-video", "mp4",
        "--newline",
        "--progress-template", "download:[progress] %(progress._percent_str)s",
        "--no-mtime",
        "--force-overwrites",
        "--no-part",
        // A large video: go on after a dropped connection, and never leave a piece out.
        "--retries", "30",
        "--fragment-retries", "30",
        "--socket-timeout", "30",
        "--abort-on-unavailable-fragments",
    ]
    .map(OsString::from));
    if from_ms.is_some() || to_ms.is_some() {
        a.push("--download-sections".into());
        a.push(format!("*{}-{}", secs(from_ms.unwrap_or(0)), to_ms.map(secs).unwrap_or_else(|| "inf".into())).into());
        a.push("--force-keyframes-at-cuts".into());
    }
    a.push("-o".into());
    a.push(out.into());
    a.push("--".into());
    a.push(url.into());
    a
}

/// A percentage from a yt-dlp progress line, or from FFmpeg's `time=` when cutting a part of known length.
fn percent(line: &str, part_ms: Option<u64>) -> Option<u8> {
    if let Some(rest) = line.strip_prefix("[progress]") {
        let n: f64 = rest.trim().trim_end_matches('%').trim().parse().ok()?;
        return Some(n.clamp(0.0, 100.0) as u8);
    }
    let part = part_ms.filter(|&p| p > 0)?;
    let t = line.split("time=").nth(1)?.split_whitespace().next()?;
    let mut ms = 0f64;
    for piece in t.split(':') {
        ms = ms * 60.0 + piece.parse::<f64>().ok()?;
    }
    Some(((ms * 1000.0 / part as f64) * 100.0).clamp(0.0, 100.0) as u8)
}

/// What yt-dlp and FFmpeg say, by words in it, and what the app says instead (DUB-160). The first that fits counts.
const REASONS: [(&[&str], &str); 11] = [
    (&["no space left", "not enough space"], "your disk is full"),
    (&["private"], "it's private"),
    (&["confirm your age", "age-restricted", "inappropriate"], "it has an age limit"),
    (&["channel's members", "members-only", "join this channel"], "it's only for the channel's members"),
    (&["your country", "your location"], "it can't be watched in your country"),
    (&["will begin in", "premieres in"], "it hasn't started yet"),
    (&["payment", "purchase"], "it has to be paid for"),
    (&["requested format", "drm"], "YouTube doesn't let it be downloaded"),
    (&["not a bot", "http error 403", "http error 429", "http error 5", "too many requests", "try again later"], "YouTube refuses it right now. Try again later"),
    (&["resolve", "getaddrinfo", "timed out", "urlopen", "connection", "unreachable", "certificate", "handshake"], "YouTube can't be reached. Check your internet connection"),
    (&["unavailable", "not available", "isn't available", "no longer available", "been removed", "terminated", "does not exist"], "it isn't available on YouTube"),
];

/// Plain words for what went wrong. The program's own go to the log.
fn plain(raw: &str) -> String {
    eprintln!("yt-dlp: {}", raw.trim());
    let said = raw.to_lowercase().replace('\u{2019}', "'");
    let known = REASONS.iter().find(|(words, _)| words.iter().any(|w| said.contains(w)));
    known.map_or("something went wrong. Try again later", |(_, why)| why).to_string()
}

/// What went wrong, from the last error yt-dlp wrote.
fn last_error(stderr: &str) -> String {
    let line = stderr.lines().rev().find(|l| l.starts_with("ERROR:")).or_else(|| stderr.lines().rev().find(|l| !l.trim().is_empty())).unwrap_or("");
    // Without "ERROR: [youtube] id:": an id can have any letters in it.
    let msg = line.trim_start_matches("ERROR:").trim();
    plain(if msg.starts_with('[') { msg.split_once(": ").map_or(msg, |(_, m)| m) } else { msg })
}

fn parse_info(json: &[u8]) -> io::Result<LinkInfo> {
    let v: serde_json::Value = serde_json::from_slice(json).map_err(|e| io::Error::other(plain(&e.to_string())))?;
    let length_ms = v["duration"].as_f64().filter(|d| *d > 0.0).map(|d| (d * 1000.0).round() as u64);
    let Some(length_ms) = length_ms else {
        return Err(io::Error::other(if v["is_live"].as_bool() == Some(true) { "Live streams can't be used" } else { "It has no length" }));
    };
    Ok(LinkInfo {
        title: v["title"].as_str().unwrap_or("").to_string(),
        length_ms,
        picture: v["thumbnail"].as_str().filter(|t| t.starts_with("https://")).map(str::to_string),
        heights: heights(&v),
        frames: frames(&v),
    })
}

/// The largest pictures YouTube shows over its own timeline ("storyboards"), as yt-dlp lists them among the formats.
fn frames(v: &serde_json::Value) -> Option<Frames> {
    let read = |f: &serde_json::Value| {
        let n = |name: &str| f[name].as_u64().filter(|n| *n > 0).map(|n| n as u32);
        let sheets: Vec<String> = f["fragments"].as_array()?.iter().filter_map(|s| s["url"].as_str()).filter(|u| u.starts_with("https://")).map(str::to_string).collect();
        let every_ms = (1000.0 / f["fps"].as_f64().filter(|fps| *fps > 0.0)?).round().max(1.0) as u64;
        (!sheets.is_empty()).then_some(Frames { width: n("width")?, height: n("height")?, columns: n("columns")?, rows: n("rows")?, every_ms, sheets })
    };
    v["formats"].as_array()?.iter().filter(|f| f["format_note"].as_str() == Some("storyboard")).filter_map(read).max_by_key(|f| f.width)
}

/// The heights of the formats with a picture (not storyboards), highest first, each once.
fn heights(v: &serde_json::Value) -> Vec<u32> {
    let mut h: Vec<u32> = v["formats"]
        .as_array()
        .map(|f| {
            f.iter()
                .filter(|f| f["vcodec"].as_str().is_some_and(|c| c != "none") && f["format_note"].as_str() != Some("storyboard"))
                .filter_map(|f| f["height"].as_u64().map(|h| h as u32))
                .filter(|h| *h >= 144)
                .collect()
        })
        .unwrap_or_default();
    h.sort_unstable_by(|a, b| b.cmp(a));
    h.dedup();
    h
}

#[cfg(test)]
mod tests {
    use super::*;

    /// DUB-124: "Downloading from YouTube…" stood at 0% until the whole download was over.
    #[test]
    #[cfg(unix)]
    fn the_progress_comes_while_it_downloads() {
        let dir = std::env::temp_dir().join(format!("letsdubit-yt-progress-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (exe, out) = (dir.join("yt-dlp"), dir.join("out.mp4"));
        // Prints as yt-dlp does with --newline, and ends only once 40% was told.
        let told = dir.join("told");
        std::fs::write(&exe, format!("#!/bin/sh\necho '[progress]  10.0%'\necho '[progress]  40.0%'\ni=0\nwhile [ ! -e '{0}' ] && [ $i -lt 50 ]; do sleep 0.1; i=$((i+1)); done\n[ -e '{0}' ] && : > '{1}'\n", told.display(), out.display())).unwrap();
        std::fs::set_permissions(&exe, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
        let mut seen = vec![];
        let got = YtDlp::new(&exe, None, None, false).download("https://youtu.be/x", None, None, None, &out, &mut |n| {
            if n == 40 {
                std::fs::write(&told, "").unwrap();
            }
            seen.push(n);
            true
        });
        let _ = std::fs::remove_dir_all(&dir);
        got.unwrap();
        assert!(seen.contains(&40), "{seen:?}");
    }

    #[test]
    fn lines_end_with_either_character() {
        let mut lines = vec![];
        each_line(&b"[progress] 1%\n[progress] 2%\r\ntime=1\rtime=2\rlast"[..], |l| lines.push(l));
        assert_eq!(lines, ["[progress] 1%", "[progress] 2%", "time=1", "time=2", "last"]);
    }

    /// DUB-90: the yt-dlp shipped on macOS starts another one, which kept downloading after Stop.
    #[test]
    #[cfg(unix)]
    fn stop_ends_what_yt_dlp_started_too() {
        let mut child = YtDlp::new("sh", None, None, false).command().args(["-c", "sleep 30 & echo $!; wait"]).stdout(Stdio::piped()).spawn().unwrap();
        let mut started = String::new();
        std::io::BufRead::read_line(&mut BufReader::new(child.stdout.take().unwrap()), &mut started).unwrap();
        kill_tree(&mut child);
        let runs = || {
            let ps = Command::new("ps").args(["-o", "stat=", "-p", started.trim()]).output().unwrap();
            let stat = String::from_utf8_lossy(&ps.stdout).trim().to_string();
            !stat.is_empty() && !stat.starts_with('Z')
        };
        for _ in 0..20 {
            if !runs() {
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        panic!("it still runs");
    }

    #[test]
    fn asks_for_just_the_part_as_mp4_and_ends_options_before_the_link() {
        let a: Vec<String> = fetch_args("https://www.youtube.com/watch?v=dQw4w9WgXcQ", Some(61_500), Some(90_000), Some(720), Path::new("p/download.mp4"))
            .into_iter().map(|s| s.into_string().unwrap()).collect();
        let at = |k: &str| a[a.iter().position(|x| x == k).unwrap() + 1].clone();
        assert_eq!(at("--download-sections"), "*61.5-90");
        assert_eq!(at("--merge-output-format"), "mp4");
        assert_eq!(at("-f"), direct_format(Some(720)));
        assert_eq!(at("-o"), "p/download.mp4");
        assert!(a.contains(&"--force-keyframes-at-cuts".into()));
        assert_eq!(a[a.len() - 2..], ["--".to_string(), "https://www.youtube.com/watch?v=dQw4w9WgXcQ".to_string()]);
        let whole: Vec<String> = fetch_args("u", None, None, None, Path::new("o.mp4")).into_iter().map(|s| s.into_string().unwrap()).collect();
        assert!(!whole.contains(&"--download-sections".into()));
        assert!(whole.windows(2).any(|w| w == ["-f", "bv*+ba/b"]), "no quality picked: the best it has");
        let tail: Vec<String> = fetch_args("u", Some(5000), None, None, Path::new("o.mp4")).into_iter().map(|s| s.into_string().unwrap()).collect();
        assert!(tail.contains(&"*5-inf".into()));
    }

    #[test]
    fn deno_and_ffmpeg_are_passed_to_yt_dlp() {
        let y = YtDlp::new("yt-dlp.exe", Some("C:/app/deno.exe".into()), Some("C:/app".into()), false);
        let a: Vec<String> = y.common().into_iter().map(|s| s.into_string().unwrap()).collect();
        assert!(a.windows(2).any(|w| w == ["--js-runtimes", "deno:C:/app/deno.exe"]), "{a:?}");
        assert!(a.windows(2).any(|w| w == ["--ffmpeg-location", "C:/app"]), "{a:?}");
        assert!(a.contains(&"--ignore-config".into()), "a user's yt-dlp config must not change what the app gets");
    }

    #[test]
    fn reads_progress_from_yt_dlp_and_from_ffmpeg() {
        assert_eq!(percent("[progress]  45.3%", None), Some(45));
        assert_eq!(percent("[progress] 100.0%", None), Some(100));
        assert_eq!(percent("frame=  100 fps=0.0 q=-1.0 size=1024kB time=00:00:15.00 bitrate=559.2kbits/s", Some(30_000)), Some(50));
        assert_eq!(percent("time=00:00:15.00", None), None, "no length, no percentage");
        assert_eq!(percent("[youtube] Extracting URL", Some(30_000)), None);
    }

    #[test]
    fn reads_the_title_length_and_picture_and_says_what_went_wrong() {
        let i = parse_info(br#"{"title":"Never","duration":212.4,"thumbnail":"https://i.ytimg.com/vi/x/maxresdefault.jpg"}"#).unwrap();
        assert_eq!(i, LinkInfo { title: "Never".into(), length_ms: 212_400, picture: Some("https://i.ytimg.com/vi/x/maxresdefault.jpg".into()), heights: vec![], frames: None });
        assert_eq!(parse_info(br#"{"title":"Live","is_live":true}"#).unwrap_err().to_string(), "Live streams can't be used");
        assert_eq!(last_error("WARNING: x\nERROR: [youtube] dQw4w9WgXcQ: Video unavailable. This video is private\n"), "it's private");
        assert_eq!(secs(61_500), "61.5");
        assert_eq!(secs(90_000), "90");
    }

    /// DUB-160 (finding 139): the errors showed yt-dlp's own text.
    #[test]
    fn what_went_wrong_is_said_in_plain_words() {
        for (said, why) in [
            ("ERROR: [youtube] privateXXXX: Video unavailable", "it isn't available on YouTube"),
            ("ERROR: [youtube] x: Private video. Sign in if you've been granted access to this video. Use --cookies-from-browser or --cookies for the authentication.", "it's private"),
            ("ERROR: [youtube] x: Sign in to confirm your age. This video may be inappropriate for some users.", "it has an age limit"),
            ("ERROR: [youtube] x: Sign in to confirm you\u{2019}re not a bot. Use --cookies-from-browser", "YouTube refuses it right now. Try again later"),
            ("ERROR: [youtube] x: The uploader has not made this video available in your country", "it can't be watched in your country"),
            ("ERROR: [youtube] x: Join this channel to get access to members-only content like this video", "it's only for the channel's members"),
            ("ERROR: [youtube] x: This live event will begin in 3 hours.", "it hasn't started yet"),
            ("ERROR: [youtube] x: Requested format is not available. Use --list-formats", "YouTube doesn't let it be downloaded"),
            ("ERROR: unable to download video data: HTTP Error 403: Forbidden", "YouTube refuses it right now. Try again later"),
            ("ERROR: unable to download video data: HTTP Error 503: Service Unavailable", "YouTube refuses it right now. Try again later"),
            ("ERROR: [youtube] x: Unable to download API page: <urlopen error [Errno 11001] getaddrinfo failed> (caused by URLError(gaierror(11001, 'getaddrinfo failed')))", "YouTube can't be reached. Check your internet connection"),
            ("ERROR: unable to write data: [Errno 28] No space left on device", "your disk is full"),
            ("Traceback (most recent call last):\nKeyError: 'x'", "something went wrong. Try again later"),
            ("", "something went wrong. Try again later"),
        ] {
            assert_eq!(last_error(said), why, "{said}");
        }
    }

    /// Jakub, 16 Dec: "YouTube import should allow quality selection".
    /// Finding 78: the pictures From and To show, as yt-dlp's `_extract_storyboard` gives them.
    #[test]
    fn the_largest_storyboard_gives_the_pictures_of_the_video() {
        let i = parse_info(br#"{"title":"T","duration":212,"formats":[
            {"format_id":"sb1","format_note":"storyboard","vcodec":"none","width":80,"height":45,"fps":0.5,"rows":10,"columns":10,"fragments":[{"url":"https://i.ytimg.com/sb/x/storyboard3_L1/M0.jpg"}]},
            {"format_id":"sb0","format_note":"storyboard","vcodec":"none","width":160,"height":90,"fps":0.5,"rows":5,"columns":5,"fragments":[{"url":"https://i.ytimg.com/sb/x/storyboard3_L2/M0.jpg","duration":50},{"url":"https://i.ytimg.com/sb/x/storyboard3_L2/M1.jpg","duration":50}]},
            {"format_id":"137","vcodec":"avc1","height":1080}]}"#).unwrap();
        let sheets = ["M0", "M1"].map(|m| format!("https://i.ytimg.com/sb/x/storyboard3_L2/{m}.jpg")).to_vec();
        assert_eq!(i.frames, Some(Frames { width: 160, height: 90, columns: 5, rows: 5, every_ms: 2000, sheets }));
        assert_eq!(i.heights, [1080]);
    }

    #[test]
    fn lists_the_heights_a_video_has_highest_first_without_sound_only_or_storyboards() {
        let i = parse_info(br#"{"title":"T","duration":10,"formats":[
            {"format_id":"sb0","vcodec":"none","format_note":"storyboard","height":90},
            {"vcodec":"none","acodec":"opus"},
            {"vcodec":"avc1","height":360},{"vcodec":"vp9","height":1080},{"vcodec":"avc1","height":720},{"vcodec":"vp9","height":720}]}"#).unwrap();
        assert_eq!(i.heights, vec![1080, 720, 360]);
    }

    /// DUB-18 (review): with --no-part, a download cut off by a crash was left as download.mp4
    /// and Try again took it for a whole one. It's written aside and renamed once complete.
    #[test]
    fn a_download_is_written_aside_until_it_is_complete() {
        assert_eq!(aside(Path::new("p/download.mp4"), "partial"), Path::new("p/download.partial.mp4"));
    }

    /// Jakub, 19 Dec 23:05: "When youtube video is large it just fails with weird error. Can you make it never fail
    /// no matter the size?" FFmpeg lost the connection on 15 minutes of it, and yt-dlp still said it worked: the
    /// file had sound and no picture.
    #[test]
    fn a_long_part_is_cut_from_the_whole_video_not_from_the_network() {
        let long = Some(DIRECT_MAX_MS + 1);
        let mut asked = vec![];
        part_or_whole(long, &mut |how| { asked.push(how); Ok(()) }).unwrap();
        assert_eq!(asked, [How::WholeThenCut]);
        // Up to the end of a video of unknown length: it may be long.
        let mut asked = vec![];
        part_or_whole(None, &mut |how| { asked.push(how); Ok(()) }).unwrap();
        assert_eq!(asked, [How::WholeThenCut]);
    }

    #[test]
    fn a_short_part_that_fails_is_cut_from_the_whole_video_but_a_stop_stops() {
        let mut asked = vec![];
        part_or_whole(Some(30_000), &mut |how| { asked.push(how); if how == How::Direct { Err(io::Error::other("no picture")) } else { Ok(()) } }).unwrap();
        assert_eq!(asked, [How::Direct, How::WholeThenCut]);
        let mut asked = vec![];
        let e = part_or_whole(Some(30_000), &mut |how| { asked.push(how); Err(io::ErrorKind::Interrupted.into()) }).unwrap_err();
        assert_eq!((asked, e.kind()), (vec![How::Direct], io::ErrorKind::Interrupted));
    }

    #[test]
    fn a_download_without_its_picture_is_not_taken_for_a_whole_one() {
        assert!(!picture_there("", Some(900_000)), "sound only: ffprobe lists no picture");
        assert!(!picture_there("12.5\n", Some(900_000)), "the picture stops after 12 s");
        assert!(picture_there("899.9\r\n", Some(900_000)));
        assert!(picture_there("1059.6\n", None));
        assert!(picture_there("N/A\n", Some(900_000)), "a picture whose length isn't written down");
    }

    #[test]
    fn a_dropped_piece_fails_instead_of_leaving_a_hole_and_is_tried_many_times() {
        let a: Vec<String> = fetch_args("u", None, None, None, Path::new("o.mp4")).into_iter().map(|s| s.into_string().unwrap()).collect();
        assert!(a.contains(&"--abort-on-unavailable-fragments".into()), "{a:?}");
        for k in ["--retries", "--fragment-retries"] {
            assert!(a.windows(2).any(|w| w == [k, "30"]), "{k} {a:?}");
        }
        // Straight from the network only over plain https: FFmpeg can't keep a streamed (m3u8) one going.
        let a: Vec<String> = fetch_args("u", Some(0), Some(30_000), Some(720), Path::new("o.mp4")).into_iter().map(|s| s.into_string().unwrap()).collect();
        assert!(a.contains(&"bv*[height<=720][protocol^=http]+ba[protocol^=http]/b[height<=720][protocol^=http]".into()), "{a:?}");
    }

    #[test]
    fn the_cut_copies_the_picture_and_sound_as_they_are() {
        let a: Vec<String> = cut_args(Path::new("w.mp4"), Some(61_500), Some(90_000), Path::new("o.mp4")).into_iter().map(|s| s.into_string().unwrap()).collect();
        assert!(a.windows(4).any(|w| w == ["-ss", "61.5", "-to", "90"]), "{a:?}");
        assert!(a.windows(2).any(|w| w == ["-c", "copy"]), "{a:?}");
        let a: Vec<String> = cut_args(Path::new("w.mp4"), Some(5_000), None, Path::new("o.mp4")).into_iter().map(|s| s.into_string().unwrap()).collect();
        assert!(!a.contains(&"-to".into()), "{a:?}");
    }

    /// A stopped or failed download of a large video left its pieces (hundreds of MB) behind.
    #[test]
    fn nothing_of_an_unfinished_download_is_left() {
        let dir = std::env::temp_dir().join(format!("letsdubit-ytdlp-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for f in ["download.partial.f616.mp4", "download.partial.mp4", "download.whole.f251.webm", "speech.wav"] {
            std::fs::write(dir.join(f), "x").unwrap();
        }
        clear(&dir.join("download.mp4"));
        let left: Vec<_> = std::fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(left, ["speech.wav"]);
    }
}
