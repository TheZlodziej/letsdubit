//! The core's `Media` with the FFmpeg command-line tools.
//!
//! The playback proxy is H.264 + AAC in MP4, at most 720 pixels high, with the
//! index at the front, so every webview and browser can play and stream it.

use letsdubit_core::ports::{Media, Progress};
use std::io::{self, BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::OnceLock;
use std::thread::JoinHandle;

mod running;
pub use running::stop_all;
use running::start;

pub struct Ffmpeg {
    /// Folder holding ffmpeg and ffprobe; empty = find them on PATH.
    dir: PathBuf,
    knows: OnceLock<Knows>,
}

/// What this FFmpeg can do: builds differ (DUB-48). The one shipped with the app has no x264 (it's GPL) and is
/// too new for `-filter_complex_script`; one on PATH can be too old for what replaced it.
#[derive(Debug, Clone, Copy)]
struct Knows {
    x264: bool,
    old_script: bool,
}

impl Knows {
    /// From what `-encoders` and `-h long` print.
    fn from(encoders: &str, help: &str) -> Self {
        Self { x264: encoders.split_whitespace().any(|w| w == "libx264"), old_script: help.contains("-filter_complex_script") }
    }

    /// H.264: x264 at quality `crf`, else OpenH264 at `bitrate`.
    fn encoder(&self, crf: &'static str, bitrate: &'static str) -> Vec<&'static str> {
        if self.x264 { vec!["-c:v", "libx264", "-preset", "veryfast", "-crf", crf] } else { vec!["-c:v", "libopenh264", "-b:v", bitrate] }
    }

    /// The option that reads the filter from a file.
    fn script(&self) -> &'static str {
        if self.old_script { "-filter_complex_script" } else { "-/filter_complex" }
    }
}

impl Ffmpeg {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into(), knows: OnceLock::new() }
    }

    fn knows(&self) -> &Knows {
        self.knows.get_or_init(|| {
            let says = |args: &[&str]| self.tool("ffmpeg").arg("-hide_banner").args(args).output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
            Knows::from(&says(&["-encoders"]), &says(&["-h", "long"]))
        })
    }

    fn tool(&self, name: &str) -> Command {
        let mut c = Command::new(if self.dir.as_os_str().is_empty() { PathBuf::from(name) } else { self.dir.join(name) });
        c.stdin(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console flashes
        }
        c
    }
}

/// Puts this app in a Windows job that ends every program it started (and
/// theirs) when it closes, so a playback copy in progress can't keep running
/// on its own. Call once at startup. Does nothing elsewhere.
pub fn end_with_app() -> io::Result<()> {
    #[cfg(windows)]
    {
        job::kill_children_on_exit()
    }
    #[cfg(not(windows))]
    {
        Ok(())
    }
}

/// While `on`, programs the app starts keep running after it closes: an update's installer must (DUB-37).
/// Those started before still end with the app.
pub fn let_new_programs_outlive_app(on: bool) -> io::Result<()> {
    #[cfg(windows)]
    {
        job::let_new_programs_leave(on)
    }
    #[cfg(not(windows))]
    {
        let _ = on;
        Ok(())
    }
}

#[cfg(windows)]
mod job {
    use std::ffi::c_void;
    use std::io;
    use std::sync::atomic::{AtomicPtr, Ordering};

    /// The app's job, once it is in one.
    static JOB: AtomicPtr<c_void> = AtomicPtr::new(std::ptr::null_mut());

    #[repr(C)]
    #[derive(Default)]
    struct BasicLimits {
        per_process_user_time: i64,
        per_job_user_time: i64,
        limit_flags: u32,
        min_working_set: usize,
        max_working_set: usize,
        active_process_limit: u32,
        affinity: usize,
        priority_class: u32,
        scheduling_class: u32,
    }
    #[repr(C)]
    #[derive(Default)]
    struct ExtendedLimits {
        basic: BasicLimits,
        io: [u64; 6],
        process_memory: usize,
        job_memory: usize,
        peak_process_memory: usize,
        peak_job_memory: usize,
    }
    const EXTENDED_LIMIT_INFORMATION: i32 = 9;
    const KILL_ON_JOB_CLOSE: u32 = 0x2000;
    /// New programs start outside the job.
    const SILENT_BREAKAWAY_OK: u32 = 0x1000;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn CreateJobObjectW(attributes: *const c_void, name: *const u16) -> *mut c_void;
        fn SetInformationJobObject(job: *mut c_void, class: i32, info: *const c_void, len: u32) -> i32;
        fn AssignProcessToJobObject(job: *mut c_void, process: *mut c_void) -> i32;
        fn GetCurrentProcess() -> *mut c_void;
    }

    pub fn kill_children_on_exit() -> io::Result<()> {
        // SAFETY: plain Win32 calls with valid arguments. The job handle is
        // left open on purpose: Windows closes it when the app ends, which
        // ends everything in the job.
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return Err(io::Error::last_os_error());
            }
            limit(job, KILL_ON_JOB_CLOSE)?;
            if AssignProcessToJobObject(job, GetCurrentProcess()) == 0 {
                return Err(io::Error::last_os_error());
            }
            JOB.store(job, Ordering::Relaxed);
        }
        Ok(())
    }

    pub fn let_new_programs_leave(on: bool) -> io::Result<()> {
        let job = JOB.load(Ordering::Relaxed);
        if job.is_null() {
            return Ok(());
        }
        limit(job, if on { KILL_ON_JOB_CLOSE | SILENT_BREAKAWAY_OK } else { KILL_ON_JOB_CLOSE })
    }

    fn limit(job: *mut c_void, flags: u32) -> io::Result<()> {
        let mut limits = ExtendedLimits::default();
        limits.basic.limit_flags = flags;
        let len = std::mem::size_of::<ExtendedLimits>() as u32;
        // SAFETY: an open job handle, and limits of the size given.
        let set = unsafe { SetInformationJobObject(job, EXTENDED_LIMIT_INFORMATION, &limits as *const _ as *const c_void, len) };
        if set == 0 { Err(io::Error::last_os_error()) } else { Ok(()) }
    }
}

/// A file that starts later than this by its own clock doesn't start at 0.
const LATE_START_S: f64 = 0.1;

fn secs(ms: u64) -> String {
    format!("{:.3}", ms as f64 / 1000.0)
}

/// The error of an FFmpeg that failed. Only its own words say that the disk is full (DUB-222).
fn failed(said: &[u8], otherwise: String) -> io::Error {
    let said = String::from_utf8_lossy(said);
    let full = ["No space left on device", "not enough space on the disk"].iter().any(|words| said.contains(words));
    if full { io::ErrorKind::StorageFull.into() } else { io::Error::other(otherwise) }
}

/// What it says, read while it runs: a full pipe would hold it up.
fn hear(child: &mut Child) -> JoinHandle<Vec<u8>> {
    let mut from = child.stderr.take().expect("piped");
    std::thread::spawn(move || {
        let mut said = Vec::new();
        let _ = from.read_to_end(&mut said);
        said
    })
}

impl Ffmpeg {
    /// Runs FFmpeg to its end; an error says it could not do `what`.
    fn run(&self, what: &str, args: impl FnOnce(&mut Command) -> &mut Command) -> io::Result<()> {
        let mut c = self.tool("ffmpeg");
        c.args(["-y", "-v", "error"]).stdout(Stdio::null()).stderr(Stdio::piped());
        let (child, _listed) = start(args(&mut c))?;
        let done = child.wait_with_output()?;
        if done.status.success() { Ok(()) } else { Err(failed(&done.stderr, format!("ffmpeg could not {what}"))) }
    }

    /// The output options of a video every webview and browser plays: at most `height` high (an even number: H.264 takes no other), H.264 at `crf` (or
    /// `bitrate`, see [`Knows::encoder`]), its sound at `sound`. `more` picture filters come after the size.
    fn playable(&self, height: u32, more: &str, crf: &'static str, bitrate: &'static str, sound: &str) -> Vec<String> {
        let scale = format!("scale=-2:'trunc(min({height},ih)/2)*2'{more}");
        let mut args = vec!["-map", "0:v:0", "-map", "0:a:0?", "-vf", &scale];
        args.extend(self.knows().encoder(crf, bitrate));
        args.extend(["-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", sound, "-ac", "2", "-movflags", "+faststart"]);
        args.into_iter().map(str::to_string).collect()
    }

    /// Converts `from_ms` to `to_ms` of the video to the playback format, calling `done` with
    /// how many ms of it are done; false ends FFmpeg. A `part` to join with others has no picture that starts past
    /// its end, and uncompressed sound that is exactly as long as asked (DUB-113).
    fn convert(&self, video: &Path, out: &Path, from_ms: u64, to_ms: u64, part: bool, done: &mut dyn FnMut(u64) -> bool) -> io::Result<()> {
        let end = secs(to_ms - from_ms);
        // Put on whole pictures here: FFmpeg would do it after the cut, and could move the last one past it.
        let picture = if part { format!(",fps='if(between(source_fps,1,1000),source_fps,25)':start_time=0,trim=end={end}") } else { String::new() };
        let sound = if part { vec!["-af".to_string(), format!("aresample=async=1:first_pts=0,apad,atrim=end={end}"), "-c:a".into(), "pcm_s16le".into()] } else { vec![] };
        let (mut child, _listed) = start(self
            .tool("ffmpeg")
            .args(["-y", "-v", "error", "-nostats", "-progress", "pipe:1", "-ss", &secs(from_ms), "-to", &secs(to_ms), "-i"])
            .arg(video)
            .args(self.playable(720, &picture, "23", "2500k", PROXY_SOUND))
            .args(sound)
            .arg(out)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped()))?;
        let said = hear(&mut child);
        let mut ms = 0;
        for line in BufReader::new(child.stdout.take().expect("piped")).lines().map_while(Result::ok) {
            let Some(us) = line.strip_prefix("out_time_us=") else { continue };
            // "N/A" until the first frame: asked all the same, so it can be stopped then too.
            ms = us.trim().parse::<u64>().map_or(ms, |us| (us / 1000).min(to_ms - from_ms));
            if !done(ms) {
                let _ = child.kill();
                // Ended before its file is deleted: Windows keeps an open one.
                child.wait()?;
                return Err(io::ErrorKind::Interrupted.into());
            }
        }
        if child.wait()?.success() {
            Ok(())
        } else {
            Err(failed(&said.join().unwrap_or_default(), "ffmpeg could not convert the video".into()))
        }
    }
}

/// The original sound under the takes: each part turned down by its gain, or silent at minus infinity. One volume
/// filter for each level, in the order they first come.
pub(crate) fn under_takes(ducks: &[(u64, u64, f32)]) -> String {
    if ducks.is_empty() {
        return "anull".into();
    }
    let mut levels: Vec<f32> = Vec::new();
    for d in ducks {
        if !levels.contains(&d.2) {
            levels.push(d.2);
        }
    }
    let filters: Vec<String> = levels
        .iter()
        .map(|g| {
            let when: Vec<String> = ducks.iter().filter(|d| d.2 == *g).map(|(a, b, _)| format!("between(t,{},{})", secs(*a), secs(*b))).collect();
            let volume = if g.is_finite() { format!("{g}dB") } else { "0".to_string() };
            format!("volume=volume={volume}:enable='{}'", when.join("+"))
        })
        .collect();
    filters.join(",")
}

impl Media for Ffmpeg {
    fn available(&self) -> bool {
        let ok = |n: &str| self.tool(n).arg("-version").stdout(Stdio::null()).stderr(Stdio::null()).status().is_ok_and(|s| s.success());
        ok("ffmpeg") && ok("ffprobe")
    }

    fn length_ms(&self, video: &Path) -> Option<u64> {
        let out = self
            .tool("ffprobe")
            // V, not v: a song's cover isn't a picture (DUB-149).
            .args(["-v", "error", "-select_streams", "V:0", "-show_entries", "stream=index:format=duration,start_time", "-of", "default=nw=1"])
            .arg(video)
            .stderr(Stdio::null())
            .output()
            .ok()?;
        let said = String::from_utf8_lossy(&out.stdout);
        let of = |name: &str| said.lines().find_map(|l| l.trim().strip_prefix(name));
        if !out.status.success() || of("index=").is_none() {
            return None;
        }
        let secs: f64 = of("duration=")?.parse().ok()?;
        // Some files say when they end, not how long they are: one that starts later is measured (DUB-213).
        let start: f64 = of("start_time=").and_then(|s| s.parse().ok()).unwrap_or(0.0);
        let secs = if start > LATE_START_S { self.end_s(video, secs).map_or(secs, |end| end - start) } else { secs };
        (secs > 0.0).then(|| (secs * 1000.0).round() as u64)
    }

    fn only_sound(&self, file: &Path) -> bool {
        self.length_ms(file).is_none() && self.has_sound(file)
    }

    fn clip(&self, video: &Path, out: &Path, from_ms: u64, to_ms: u64) -> io::Result<()> {
        self.run("make the clip", |c| {
            c.args(["-ss", &secs(from_ms), "-to", &secs(to_ms), "-i"])
                .arg(video)
                .args(self.playable(480, "", "28", "1000k", "96k"))
                .args(["-af", IN_STEP])
                .arg(out)
        })
    }

    fn small_sound(&self, sound: &Path, out: &Path) -> io::Result<()> {
        self.run("make the sound smaller", |c| c.arg("-i").arg(sound).args(["-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-f", "mp4"]).arg(out))
    }

    fn mix(&self, video: &Path, takes: &[(PathBuf, i64)], ducks: &[(u64, u64, f32)], out: &Path, progress: Progress) -> io::Result<()> {
        let sound = if self.has_sound(video) { format!("[0:a]{IN_STEP}") } else { format!("{SILENCE},atrim=end={}", secs(self.length_ms(video).unwrap_or(0))) };
        self.mixed(video, &[], &format!("{sound},{}[bg0];\n", under_takes(ducks)), 1, takes, out, progress)
    }

    fn mix_split(&self, video: &Path, background: &Path, voices: &Path, cuts: &[(u64, u64)], takes: &[(PathBuf, i64)], out: &Path, progress: Progress) -> io::Result<()> {
        self.mixed(video, &[background, voices], &split_bed(cuts), 2, takes, out, progress)
    }

    fn sound(&self, video: &Path, out: &Path) -> io::Result<()> {
        self.wav(video, out, &["-map", "0:a:0", "-vn", "-af", IN_STEP, "-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le"])
    }

    fn speech_of(&self, sound: &Path, out: &Path) -> io::Result<()> {
        self.wav(sound, out, SPEECH)
    }

    fn make_proxy(&self, video: &Path, out: &Path, parts: &[(u64, u64)], progress: Progress) -> io::Result<()> {
        if !progress(0) {
            return Err(io::ErrorKind::Interrupted.into());
        }
        let total: u64 = parts.iter().map(|(a, b)| b - a).sum::<u64>().max(1);
        let made = if let [(a, b)] = parts {
            self.convert(video, out, *a, *b, false, &mut |done| progress((done * 100 / total).min(99) as u8))
        } else {
            // Each part on its own, then joined without converting the picture again. A part's last picture ends a
            // little late: the list says how long it's meant to be, or every join would put the rest later (DUB-113).
            // The sound is compressed only here, as a compressed part can't be exactly as long as asked.
            let dir = out.with_extension("parts");
            std::fs::create_dir_all(&dir)?;
            let mut list = String::new();
            let mut before = 0;
            let mut made = Ok(());
            for (i, (a, b)) in parts.iter().enumerate() {
                let part = dir.join(format!("{i}.mov"));
                made = self.convert(video, &part, *a, *b, true, &mut |done| progress(((before + done) * 100 / total).min(99) as u8));
                if made.is_err() {
                    break;
                }
                before += b - a;
                list.push_str(&format!("file '{}'\nduration {}\n", part.display().to_string().replace('\\', "/").replace('\'', "'\\''"), secs(b - a)));
            }
            if made.is_ok() {
                std::fs::write(dir.join("list.txt"), list)?;
                made = self.run("join the parts", |c| {
                    c.args(["-f", "concat", "-safe", "0", "-i"]).arg(dir.join("list.txt")).args(["-c:v", "copy", "-c:a", "aac", "-b:a", PROXY_SOUND, "-movflags", "+faststart"]).arg(out)
                });
            }
            let _ = std::fs::remove_dir_all(&dir);
            made
        };
        match made {
            Ok(()) => {
                progress(100);
                Ok(())
            }
            Err(e) => {
                let _ = std::fs::remove_file(out);
                Err(e)
            }
        }
    }

    fn picture(&self, video: &Path, at_ms: u64, out: &Path) -> io::Result<()> {
        let tmp = out.with_extension("tmp.jpg");
        // Past the end FFmpeg makes no file and says nothing: the rename fails then.
        let made = self
            .run("take a picture", |c| c.args(["-ss", &secs(at_ms), "-i"]).arg(video).args(["-frames:v", "1", "-vf", "scale=-2:96", "-q:v", "4"]).arg(&tmp))
            .and_then(|()| std::fs::rename(&tmp, out));
        if made.is_err() {
            let _ = std::fs::remove_file(&tmp);
        }
        made
    }

    fn waveform(&self, video: &Path, per_second: u32, out: &Path) -> io::Result<()> {
        const RATE: u32 = 8000;
        let (child, _listed) = start(self
            .tool("ffmpeg")
            .args(["-v", "error", "-i"])
            .arg(video)
            .args(["-map", "0:a:0?", "-vn", "-af", IN_STEP, "-ac", "1", "-ar", &RATE.to_string(), "-f", "s16le", "-"])
            .stdout(Stdio::piped())
            .stderr(Stdio::null()))?;
        // A video without sound gives no samples: an empty (flat) waveform.
        let raw = child.wait_with_output()?.stdout;
        let tmp = out.with_extension("tmp");
        std::fs::write(&tmp, loudness(&raw, (RATE / per_second.max(1)) as usize))?;
        std::fs::rename(tmp, out)
    }

    fn speech(&self, video: &Path, out: &Path) -> io::Result<()> {
        self.wav(video, out, SPEECH)
    }

    fn speech_between(&self, video: &Path, from_ms: u64, to_ms: u64, out: &Path) -> io::Result<()> {
        let (from, length) = (secs(from_ms), secs(to_ms.saturating_sub(from_ms)));
        let args: Vec<&str> = ["-ss", &from, "-t", &length].into_iter().chain(SPEECH.iter().copied()).collect();
        self.wav(video, out, &args)
    }
}

/// Puts the sound where the picture is: silence before a sound that starts late and in every gap (DUB-122). Read
/// without it, all that comes after is that much too early.
const IN_STEP: &str = "aresample=async=1:min_hard_comp=0.02:first_pts=0";

/// The sound of a video that has none (DUB-124).
const SILENCE: &str = "anullsrc=r=44100:cl=stereo";

/// The playback copy's sound, in bits per second.
const PROXY_SOUND: &str = "128k";

/// 16 kHz mono, for speech-to-text and telling voices apart.
const SPEECH: &[&str] = &["-map", "0:a:0", "-vn", "-af", IN_STEP, "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le"];

/// The background whole and the voices silent in each of `cuts` (DUB-56). Both come out stereo: a mono voices file
/// would otherwise play from one side.
pub(crate) fn split_bed(cuts: &[(u64, u64)]) -> String {
    let silent: Vec<(u64, u64, f32)> = cuts.iter().map(|&(a, b)| (a, b, f32::NEG_INFINITY)).collect();
    format!("[1:a]aformat=channel_layouts=stereo[bg0];\n[2:a]aformat=channel_layouts=stereo,{}[bg1];\n", under_takes(&silent))
}

impl Ffmpeg {
    /// When the last of the file ends, by its own clock, looked for from just before `around`.
    fn end_s(&self, video: &Path, around: f64) -> Option<f64> {
        let from = format!("{}%", (around - 5.0).max(0.0));
        let out = self.tool("ffprobe").args(["-v", "error", "-read_intervals", &from, "-show_entries", "packet=pts_time,duration_time", "-of", "compact=p=0:nk=0"]).arg(video).stderr(Stdio::null()).output().ok()?;
        let of = |line: &str, name: &str| line.split('|').find_map(|f| f.strip_prefix(name)?.parse::<f64>().ok());
        String::from_utf8_lossy(&out.stdout).lines().filter_map(|l| Some(of(l, "pts_time=")? + of(l, "duration_time=").unwrap_or(0.0))).reduce(f64::max)
    }

    fn has_sound(&self, video: &Path) -> bool {
        let out = self.tool("ffprobe").args(["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=index", "-of", "csv=p=0"]).arg(video).stderr(Stdio::null()).output();
        out.is_ok_and(|o| !o.stdout.trim_ascii().is_empty())
    }

    /// The first sound of `from` as a WAV, written whole or not at all; silence as long as the video when it has none.
    fn wav(&self, from: &Path, out: &Path, format: &[&str]) -> io::Result<()> {
        let tmp = out.with_extension("tmp.wav");
        let mut c = self.tool("ffmpeg");
        c.args(["-v", "error", "-y"]);
        match self.length_ms(from).filter(|_| !self.has_sound(from)) {
            Some(length) => c.args(["-f", "lavfi", "-t", &secs(length), "-i", SILENCE]),
            None => c.arg("-i").arg(from),
        };
        let (child, _listed) = start(c.args(format).arg(&tmp).stdout(Stdio::null()).stderr(Stdio::piped()))?;
        let status = child.wait_with_output()?;
        if !status.status.success() {
            let _ = std::fs::remove_file(&tmp);
            return Err(failed(&status.stderr, String::from_utf8_lossy(&status.stderr).trim().to_string()));
        }
        std::fs::rename(tmp, out)
    }

    /// The video's picture with `beds` sounds (`bed` names them `[bg0]`, `[bg1]`...; `more` are inputs 1, 2...) and
    /// each take laid down at its time.
    #[allow(clippy::too_many_arguments)]
    fn mixed(&self, video: &Path, more: &[&Path], bed: &str, beds: usize, takes: &[(PathBuf, i64)], out: &Path, progress: Progress) -> io::Result<()> {
        // The takes are read inside the filter (amovie), named relative to their
        // folder, so neither the command line nor the filter needs long paths.
        let folder = takes.first().and_then(|(p, _)| p.parent()).map(Path::to_path_buf).unwrap_or_default();
        if takes.iter().any(|(p, _)| p.parent() != Some(folder.as_path())) {
            return Err(io::Error::other("the takes must be in one folder"));
        }
        let total = self.length_ms(video).unwrap_or(0).max(1);
        let mut graph = String::from(bed);
        for (i, (path, at)) in takes.iter().enumerate() {
            let name = path.file_name().map(|n| n.to_string_lossy().replace('\'', "")).unwrap_or_default();
            // Before the video's start, the take begins part way in (DUB-128).
            let place = if *at < 0 { format!("atrim=start={},asetpts=PTS-STARTPTS", secs(at.unsigned_abs())) } else { format!("adelay={at}:all=1") };
            graph.push_str(&format!("amovie='{name}',aformat=channel_layouts=stereo,{place}[t{i}];\n"));
        }
        // The mix is as long as its first sound: one that ends before the picture goes on in silence, or the takes after
        // it would be cut off (DUB-213).
        graph.push_str(&format!("[bg0]apad=whole_dur={}[whole];\n[whole]", secs(total)));
        for i in 1..beds {
            graph.push_str(&format!("[bg{i}]"));
        }
        for i in 0..takes.len() {
            graph.push_str(&format!("[t{i}]"));
        }
        graph.push_str(&format!("amix=inputs={}:duration=first:normalize=0[a]\n", takes.len() + beds));
        let script = out.with_extension("filter.txt");
        std::fs::write(&script, graph)?;
        let mut c = self.tool("ffmpeg");
        if !folder.as_os_str().is_empty() {
            c.current_dir(&folder);
        }
        c.args(["-y", "-v", "error", "-nostats", "-progress", "pipe:1", "-i"])
            .arg(std::path::absolute(video)?);
        for input in more {
            c.arg("-i").arg(std::path::absolute(input)?);
        }
        let (mut child, _listed) = start(c
            .arg(self.knows().script())
            .arg(std::path::absolute(&script)?)
            .args(["-map", "0:v:0", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"])
            .arg(std::path::absolute(out)?)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped()))?;
        let mut percent = 0;
        for line in BufReader::new(child.stdout.take().expect("piped")).lines().map_while(Result::ok) {
            let Some(us) = line.strip_prefix("out_time_us=") else { continue };
            // "N/A" until the first frame: asked all the same, so it can be stopped then too.
            percent = us.trim().parse::<u64>().map_or(percent, |us| (us / 1000 * 100 / total).min(99) as u8);
            if !progress(percent) {
                let _ = child.kill();
                // Ended before its files are deleted: Windows keeps an open one.
                child.wait()?;
                let _ = std::fs::remove_file(&script);
                let _ = std::fs::remove_file(out);
                return Err(io::ErrorKind::Interrupted.into());
            }
        }
        let done = child.wait_with_output()?;
        let _ = std::fs::remove_file(&script);
        if done.status.success() {
            progress(100);
            Ok(())
        } else {
            Err(failed(&done.stderr, format!("ffmpeg could not mix the video: {}", String::from_utf8_lossy(&done.stderr).trim())))
        }
    }
}

/// Peak loudness of each `chunk` samples of 16-bit little-endian audio, as 0 to 255
/// (square root, so quiet speech still shows).
fn loudness(raw: &[u8], chunk: usize) -> Vec<u8> {
    raw.chunks(chunk.max(1) * 2)
        .map(|c| {
            let peak = c.chunks_exact(2).map(|s| i16::from_le_bytes([s[0], s[1]]).unsigned_abs()).max().unwrap_or(0);
            ((peak as f64 / 32768.0).sqrt() * 255.0).round() as u8
        })
        .collect()
}

#[cfg(test)]
mod tests {
    /// Jakub, 17 Dec 12:58: "no option to remove original audio completely in the dubbed parts".
    #[test]
    fn a_muted_original_is_silent_under_the_takes_and_otherwise_turned_down() {
        assert_eq!(super::under_takes(&[(1000, 2500, -15.0)]), "volume=volume=-15dB:enable='between(t,1.000,2.500)'");
        let m = f32::NEG_INFINITY;
        assert_eq!(super::under_takes(&[(1000, 2500, m), (4000, 5000, m)]), "volume=volume=0:enable='between(t,1.000,2.500)+between(t,4.000,5.000)'");
        assert_eq!(super::under_takes(&[]), "anull");
    }

    /// Jakub, 18 Dec 03:56: where someone nobody dubbed speaks under a take, a muted original is only turned down.
    #[test]
    fn each_part_under_the_takes_has_its_own_level() {
        let m = f32::NEG_INFINITY;
        assert_eq!(
            super::under_takes(&[(900, 1500, m), (1500, 2100, -15.0), (4000, 5000, m)]),
            "volume=volume=0:enable='between(t,0.900,1.500)+between(t,4.000,5.000)',volume=volume=-15dB:enable='between(t,1.500,2.100)'"
        );
    }

    use super::*;

    /// DUB-222 (U55, U63): a full disk was "This video can't be read", or FFmpeg's own output.
    #[cfg(unix)]
    #[test]
    fn a_full_disk_is_told_from_other_failures() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("letsdubit-full-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for (says, kind) in [("av_interleaved_write_frame(): No space left on device", io::ErrorKind::StorageFull), ("moov atom not found", io::ErrorKind::Other)] {
            for name in ["ffmpeg", "ffprobe"] {
                let tool = dir.join(name);
                std::fs::write(&tool, format!("#!/bin/sh\necho '{says}' >&2\nexit 1\n")).unwrap();
                std::fs::set_permissions(&tool, std::fs::Permissions::from_mode(0o755)).unwrap();
            }
            let (media, video, out) = (Ffmpeg::new(dir.clone()), dir.join("v.mp4"), dir.join("out.mp4"));
            assert_eq!(media.make_proxy(&video, &out, &[(0, 1000)], &mut |_| true).unwrap_err().kind(), kind, "the playback copy");
            assert_eq!(media.make_proxy(&video, &out, &[(0, 1000), (2000, 3000)], &mut |_| true).unwrap_err().kind(), kind, "its parts");
            assert_eq!(media.mix(&video, &[], &[], &out, &mut |_| true).unwrap_err().kind(), kind, "the dubbed video");
            assert_eq!(media.sound(&video, &out).unwrap_err().kind(), kind, "the sound");
            assert_eq!(media.clip(&video, &out, 0, 1000).unwrap_err().kind(), kind, "a clip");
        }
        assert_eq!(failed("Datentr\u{e4}ger: There is not enough space on the disk.".as_bytes(), String::new()).kind(), io::ErrorKind::StorageFull, "Windows");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn loudness_is_the_peak_of_each_chunk() {
        let samples: Vec<u8> = [0i16, 100, -32768, 5, 0, 0, 8192, -8192].iter().flat_map(|s| s.to_le_bytes()).collect();
        assert_eq!(loudness(&samples, 2), vec![14, 255, 0, 128]);
        assert!(loudness(&[], 160).is_empty());
    }

    /// Regression: closing the app mid-copy left FFmpeg running on its own.
    /// This test runs itself again as "the app", which starts a long program
    /// and quits; the program must be gone right after.
    #[cfg(windows)]
    #[test]
    fn programs_started_by_the_app_end_when_it_closes() {
        use std::time::{Duration, Instant};
        if std::env::var_os("LETSDUBIT_JOB_CHILD").is_some() {
            end_with_app().unwrap();
            let long = Command::new("ping").args(["-n", "60", "127.0.0.1"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap();
            println!("PID={}", long.id());
            std::process::exit(0);
        }
        // Read the id, then wait for "the app" to exit. (Not output(): the
        // long program inherits the pipe and would hold it open.)
        let mut app = Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "tests::programs_started_by_the_app_end_when_it_closes", "--nocapture", "--test-threads=1"])
            .env("LETSDUBIT_JOB_CHILD", "1")
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut pid = String::new();
        for line in BufReader::new(app.stdout.take().unwrap()).lines() {
            if let Some(p) = line.unwrap().split("PID=").nth(1) {
                pid = p.trim().to_string();
                break;
            }
        }
        assert!(!pid.is_empty(), "the app printed its program's id");
        app.wait().unwrap();
        let alive = || {
            let l = Command::new("tasklist").args(["/FI", &format!("PID eq {pid}"), "/NH"]).output().unwrap();
            String::from_utf8_lossy(&l.stdout).contains("PING")
        };
        let start = Instant::now();
        while alive() && start.elapsed() < Duration::from_secs(3) {
            std::thread::sleep(Duration::from_millis(100));
        }
        let survived = alive();
        if survived {
            let _ = Command::new("taskkill").args(["/F", "/PID", &pid]).output();
        }
        assert!(!survived, "the program the app started kept running after it closed");
    }

    /// Regression, Jakub, 20 Dec 03:37: "the update downloaded and crashed". The app closes for its installer,
    /// and its job then ended the installer too. Opened like the updater does (ShellExecuteW); what ran before
    /// must still end, as it would keep the app's files in use.
    #[cfg(windows)]
    #[test]
    fn an_updates_installer_outlives_the_app_and_the_rest_does_not() {
        use std::time::Duration;
        #[link(name = "shell32")]
        unsafe extern "system" {
            fn ShellExecuteW(window: *const u8, verb: *const u16, file: *const u16, args: *const u16, dir: *const u16, show: i32) -> isize;
        }
        let dir = std::env::temp_dir().join("letsdubit-outlive");
        let (before, installer) = (dir.join("letsdubit-before.exe"), dir.join("letsdubit-installer.exe"));
        if std::env::var_os("LETSDUBIT_JOB_CHILD").is_some() {
            end_with_app().unwrap();
            Command::new(&before).args(["-n", "60", "127.0.0.1"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap();
            let_new_programs_outlive_app(true).unwrap();
            let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
            let none = std::ptr::null();
            // SAFETY: zero-ended strings that live through the call.
            let opened = unsafe { ShellExecuteW(std::ptr::null(), wide("open").as_ptr(), wide(installer.to_str().unwrap()).as_ptr(), wide("-n 60 127.0.0.1").as_ptr(), none, 0) };
            assert!(opened > 32);
            std::process::exit(0);
        }
        std::fs::create_dir_all(&dir).unwrap();
        let ping = Path::new(&std::env::var("SystemRoot").unwrap()).join("System32\\ping.exe");
        std::fs::copy(&ping, &before).unwrap();
        std::fs::copy(&ping, &installer).unwrap();
        let done = Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "tests::an_updates_installer_outlives_the_app_and_the_rest_does_not", "--test-threads=1"])
            .env("LETSDUBIT_JOB_CHILD", "1")
            .stdout(Stdio::null())
            .status()
            .unwrap();
        std::thread::sleep(Duration::from_secs(1));
        let l = Command::new("tasklist").args(["/NH", "/FO", "CSV"]).output().unwrap();
        let running = String::from_utf8_lossy(&l.stdout).to_string();
        for name in ["letsdubit-before.exe", "letsdubit-installer.exe"] {
            let _ = Command::new("taskkill").args(["/F", "/IM", name]).output();
        }
        assert!(done.success());
        assert!(running.contains("letsdubit-installer.exe"), "the installer ended with the app");
        assert!(!running.contains("letsdubit-before.exe"), "a program from before the update kept running");
    }

    /// Needs FFmpeg on PATH (as in development); skipped otherwise.
    #[test]
    fn speech_is_16khz_mono_wav_and_silence_for_a_video_without_sound() {
        let f = Ffmpeg::new("");
        if !f.available() {
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ffmpeg-speech-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (with, without) = (dir.join("with.mp4"), dir.join("without.mp4"));
        let make = |out: &Path, sound: bool| {
            let mut c = Command::new("ffmpeg");
            c.args(["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=1"]);
            if sound {
                c.args(["-f", "lavfi", "-i", "sine=f=440:d=1", "-shortest"]);
            }
            assert!(c.arg(out).status().unwrap().success());
        };
        make(&with, true);
        make(&without, false);
        let wav = dir.join("speech.wav");
        f.speech(&with, &wav).unwrap();
        let b = std::fs::read(&wav).unwrap();
        assert_eq!(&b[0..4], b"RIFF");
        assert_eq!(u16::from_le_bytes([b[22], b[23]]), 1, "mono");
        assert_eq!(u32::from_le_bytes([b[24], b[25], b[26], b[27]]), 16_000);
        // DUB-124: "Can't make the voices: the video has no sound" was the end of such a project.
        let silent = dir.join("silent.wav");
        for (make, rate) in [(Ffmpeg::speech as fn(&Ffmpeg, &Path, &Path) -> io::Result<()>, 16_000), (Ffmpeg::sound, 44_100)] {
            make(&f, &without, &silent).unwrap();
            assert!(letsdubit_core::wav::is_silent(&silent));
            let (channels, got) = letsdubit_core::wav::read_pcm16(&silent).unwrap();
            assert_eq!((channels[0].len(), got), (rate as usize, rate), "as long as the video");
        }
        assert!(!letsdubit_core::wav::is_silent(&wav));
        // Its clip and its dubbed video work too, with a take in it.
        f.clip(&without, &dir.join("clip.mp4"), 0, 1000).unwrap();
        let take = dir.join("take.wav");
        std::fs::rename(&wav, &take).unwrap();
        let out = dir.join("dubbed.mp4");
        f.mix(&without, &[(take, 0)], &[(0, 500, -15.0)], &out, &mut |_| true).unwrap();
        assert!(f.has_sound(&out));
        assert!(f.length_ms(&out).unwrap().abs_diff(1000) < 100);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// DUB-124: videos lower than 720 with an odd height, as cropped ones are, read "Can't read this video".
    #[test]
    fn a_video_with_an_odd_height_makes_a_playback_copy_and_clips() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ffmpeg-odd-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let odd = dir.join("odd.mkv");
        assert!(Command::new("ffmpeg").args(["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=321x241:d=2:r=10", "-c:v", "ffv1"]).arg(&odd).status().unwrap().success());
        let size = |v: &Path| String::from_utf8(Command::new("ffprobe").args(["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0"]).arg(v).output().unwrap().stdout).unwrap().trim().to_string();
        assert_eq!(size(&odd), "321,241");
        for parts in [&[(0, 2000)][..], &[(0, 500), (1000, 2000)][..]] {
            let proxy = dir.join("proxy.mp4");
            ff.make_proxy(&odd, &proxy, parts, &mut |_| true).unwrap();
            assert_eq!(size(&proxy), "320,240");
        }
        ff.clip(&odd, &dir.join("clip.mp4"), 0, 1000).unwrap();
        assert_eq!(size(&dir.join("clip.mp4")), "320,240");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Needs FFmpeg on PATH; skipped without it.
    #[test]
    fn keeps_only_the_parts_asked_for_one_after_another() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("FFmpeg not found: skipped");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-parts-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("in 'x'.mkv");
        let made = ff
            .tool("ffmpeg")
            .args(["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=25:duration=10", "-f", "lavfi", "-i", "sine=duration=10", "-shortest", "-c:v", "mpeg4"])
            .arg(&src)
            .status()
            .unwrap();
        assert!(made.success());
        let out = dir.join("proxy.mp4");
        let mut seen = vec![];
        ff.make_proxy(&src, &out, &[(1_000, 3_000), (6_000, 9_000)], &mut |p| { seen.push(p); true }).unwrap();
        assert_eq!((seen.first(), seen.last()), (Some(&0), Some(&100)));
        assert!(seen.windows(2).all(|w| w[0] <= w[1]), "{seen:?}");
        let len = ff.length_ms(&out).unwrap();
        assert!((4_800..=5_300).contains(&len), "two parts of 2 s and 3 s: {len}");
        assert!(!dir.join("proxy.parts").exists(), "the parts are cleaned up");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// DUB-113: each join put everything after it up to a few hundredths of a second late, and they added up: 0.16 s
    /// after four cuts. The picture and the sound of every part start when the lines say. Needs FFmpeg.
    #[test]
    fn the_parts_after_many_cuts_start_on_time() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("FFmpeg not found: skipped");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-drift-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        // White with a tone for the first 0.2 s of each 2 s, else black and silent; 23.976 pictures a second, as films are.
        let src = dir.join("in.mkv");
        let picture = "color=c=black:s=64x64:r=24000/1001:d=40,drawbox=c=white:t=fill:enable='lt(mod(t,2),0.2)'";
        let sound = "aevalsrc='if(lt(mod(t,2),0.2),0.5*sin(2*PI*1000*t),0)':s=44100:d=40";
        let made = ff
            .tool("ffmpeg")
            .args(["-y", "-v", "error", "-f", "lavfi", "-i", picture, "-f", "lavfi", "-i", sound, "-c:v", "mpeg4", "-q:v", "2", "-c:a", "pcm_s16le"])
            .arg(&src)
            .status()
            .unwrap();
        assert!(made.success());
        // Ten parts of 1.51 s, each with a flash 0.49 s in.
        let parts: Vec<(u64, u64)> = (0..10).map(|n| (n * 4_000 + 1_510, n * 4_000 + 3_020)).collect();
        let out = dir.join("proxy.mp4");
        ff.make_proxy(&src, &out, &parts, &mut |_| true).unwrap();

        let raw = |args: &[&str]| ff.tool("ffmpeg").args(["-v", "error", "-i"]).arg(&out).args(args).arg("-").output().unwrap().stdout;
        // By the clock, not by counting: silence fills any gap and pictures are repeated at 1000 a second.
        let sound: Vec<bool> = raw(&["-map", "0:a:0", "-af", "aresample=8000:async=1:first_pts=0", "-ac", "1", "-f", "s16le"])
            .chunks_exact(2)
            .map(|c| i16::from_le_bytes([c[0], c[1]]).unsigned_abs() > 3_000)
            .collect();
        let picture: Vec<bool> = raw(&["-map", "0:v:0", "-vf", "fps=1000:start_time=0,scale=1:1,format=gray", "-f", "rawvideo"]).iter().map(|&y| y > 128).collect();
        let first = |on: &[bool], per_ms: usize, from: u64, to: u64| {
            let (a, b) = (from as usize * per_ms, (to as usize * per_ms).min(on.len()));
            on[a..b].iter().position(|&x| x).map(|k| (a + k) as f64 / per_ms as f64)
        };
        let mut late = vec![];
        for n in 0..10 {
            let flash = n * 1_510 + 490;
            let of = |on: &[bool], per_ms| first(on, per_ms, flash - 300, flash + 700).map(|at| (at - flash as f64).round());
            late.push((of(&sound, 8), of(&picture, 1)));
        }
        let near = |ms: Option<f64>, most: f64| ms.is_some_and(|ms| ms.abs() <= most);
        // The picture can only change on a whole picture, 42 ms long, put at most half of one later.
        assert!(late.iter().all(|&(s, p)| near(s, 5.0) && near(p, 63.0)), "ms late (sound, picture): {late:?}");

        // Nor does a part's last picture come after the next part's first: what was cut out would flash by.
        let list = ff.tool("ffprobe").args(["-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts_time,flags", "-of", "csv=p=0"]).arg(&out).output().unwrap();
        let mut shown = -1.0f64;
        for l in String::from_utf8_lossy(&list.stdout).lines() {
            let (at, flags) = l.split_once(',').unwrap();
            let at: f64 = at.parse().unwrap();
            assert!(!flags.starts_with('K') || at > shown, "a picture from before the cut at {shown} s, after {at} s");
            shown = shown.max(at);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// DUB-68: stopping ends FFmpeg at once and deletes the half-made copy. Needs FFmpeg on PATH; skipped without it.
    /// DUB-122: with sound that starts 1.5 s after the picture, or with a gap, everything read from the video was that
    /// much too early: the waveform, the found lines, the voices, the clips and the dub. Needs FFmpeg.
    #[test]
    fn sound_that_starts_late_or_has_a_gap_stays_in_step() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("FFmpeg not found: skipped");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-late-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let make = |args: &[&str], out: &Path| assert!(ff.tool("ffmpeg").args(["-y", "-v", "error"]).args(args).arg(out).status().unwrap().success());
        // A beep of 0.2 s at each whole second, but no sound at all before 1.5 s nor from 4.5 to 6.5 s.
        let src = dir.join("in.mkv");
        let beeps = "aevalsrc='if(lt(mod(t,1),0.2),0.5*sin(2*PI*1000*t),0)':s=44100:d=10";
        make(&["-f", "lavfi", "-i", "color=c=black:s=64x64:r=25:d=10", "-f", "lavfi", "-i", beeps, "-af", "aselect='gte(t,1.5)*not(between(t,4.5,6.5))'", "-c:v", "mpeg4", "-c:a", "aac"], &src);
        let video = dir.join("proxy.mp4");
        ff.make_proxy(&src, &video, &[(0, 10_000)], &mut |_| true).unwrap();

        // When each beep starts, in ms, counting the samples of a sound file as its readers do.
        let beeps_in = |sound: &Path| {
            let raw = ff.tool("ffmpeg").args(["-v", "error", "-i"]).arg(sound).args(["-map", "0:a:0", "-f", "s16le", "-ac", "1", "-ar", "8000", "-"]).output().unwrap().stdout;
            let loud: Vec<bool> = raw.chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]).unsigned_abs() > 3_000).collect();
            let mut quiet_since = 0;
            let mut at = vec![];
            for (k, _) in loud.iter().enumerate().filter(|(_, l)| **l) {
                if at.is_empty() || k - quiet_since > 800 {
                    at.push(k as i64 / 8);
                }
                quiet_since = k;
            }
            at
        };
        let near = |got: &[i64], want: &[i64]| got.len() == want.len() && got.iter().zip(want).all(|(g, w)| (g - w).abs() <= 40);
        let all = [2_000, 3_000, 4_000, 7_000, 8_000, 9_000];

        for (name, read) in [("speech", Ffmpeg::speech as fn(&Ffmpeg, &Path, &Path) -> io::Result<()>), ("sound", Ffmpeg::sound)] {
            let out = dir.join(format!("{name}.wav"));
            read(&ff, &video, &out).unwrap();
            assert!(near(&beeps_in(&out), &all), "{name}: {:?}", beeps_in(&out));
        }
        let wave = dir.join("wave.bin");
        ff.waveform(&video, 50, &wave).unwrap();
        let wave = std::fs::read(&wave).unwrap();
        assert!(wave[5 * 50..6 * 50].iter().all(|&b| b < 10), "silent in the gap");
        assert!(wave[7 * 50 + 3] > 50 && wave[2 * 50 + 3] > 50 && wave[50 + 3] < 10);

        // A take at 5 s comes out at 5 s, and the rest of the sound where it was.
        let take = dir.join("take.wav");
        make(&["-f", "lavfi", "-i", "sine=f=1000:d=0.2,volume=12dB", "-ac", "1"], &take);
        let out = dir.join("dub.mp4");
        ff.mix(&video, &[(take, 5_000)], &[], &out, &mut |_| true).unwrap();
        assert!(near(&beeps_in(&out), &[2_000, 3_000, 4_000, 5_000, 7_000, 8_000, 9_000]), "dub: {:?}", beeps_in(&out));

        // Clips from before the sound starts, over the gap, and with no sound in them at all.
        let clip = dir.join("clip.mp4");
        ff.clip(&video, &clip, 500, 3_500).unwrap();
        assert!(near(&beeps_in(&clip), &[1_500, 2_500]), "clip: {:?}", beeps_in(&clip));
        ff.clip(&video, &clip, 3_500, 7_500).unwrap();
        assert!(near(&beeps_in(&clip), &[500, 3_500]), "clip over the gap: {:?}", beeps_in(&clip));
        ff.clip(&video, &clip, 0, 1_000).unwrap();
        assert!(ff.length_ms(&clip).is_some_and(|ms| (900..=1_200).contains(&ms)));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_stopped_proxy_leaves_no_file() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("FFmpeg not found: skipped");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-stop-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("in.mkv");
        let made = ff.tool("ffmpeg").args(["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=25:duration=10", "-c:v", "mpeg4"]).arg(&src).status().unwrap();
        assert!(made.success());
        let out = dir.join("proxy.mp4");
        for parts in [vec![(0, 10_000)], vec![(0, 4_000), (5_000, 10_000)]] {
            // The first call is before FFmpeg starts, the second while it runs.
            let mut heard = 0;
            let e = ff.make_proxy(&src, &out, &parts, &mut |_| { heard += 1; heard < 2 }).unwrap_err();
            assert_eq!((e.kind(), heard), (io::ErrorKind::Interrupted, 2));
            assert!(!out.exists() && !dir.join("proxy.parts").exists());
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Finding 134: "Export has no Stop."
    #[test]
    fn a_take_after_the_end_of_the_videos_sound_is_in_the_mix() {
        // DUB-213: a 6 s picture whose sound stops after 2 s.
        let ff = Ffmpeg::new("");
        if !ff.available() {
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-short-sound-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (video, take, out) = (dir.join("v.mp4"), dir.join("1.wav"), dir.join("out.mp4"));
        let made = |args: &[&str], to: &Path| assert!(Command::new("ffmpeg").args(["-y", "-v", "error"]).args(args).arg(to).status().unwrap().success());
        made(&["-f", "lavfi", "-i", "color=s=64x36:d=6", "-f", "lavfi", "-i", "sine=f=200:d=2", "-pix_fmt", "yuv420p"], &video);
        made(&["-f", "lavfi", "-i", "sine=f=900:d=1"], &take);
        ff.mix(&video, &[(take.clone(), 4_000)], &[], &out, &mut |_| true).unwrap();
        assert!(level(&ff, &out, 4_200, 4_800) > 0.05, "the take is heard");
        assert!(level(&ff, &out, 2_500, 3_500) < 0.001, "nothing before it");
        assert!(ff.length_ms(&out).unwrap().abs_diff(6_000) < 100);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_video_that_starts_later_is_as_long_as_it_plays() {
        // DUB-213: an MKV whose clock starts at 7.28 s says when it ends.
        let ff = Ffmpeg::new("");
        if !ff.available() {
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-late-start-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for file in ["v.mkv", "v.ts", "v.mp4"] {
            let video = dir.join(file);
            let ok = Command::new("ffmpeg").args(["-y", "-v", "error", "-f", "lavfi", "-i", "color=s=64x36:d=8", "-f", "lavfi", "-i", "sine=d=8", "-output_ts_offset", "7.28", "-pix_fmt", "yuv420p"]).arg(&video).status().unwrap();
            assert!(ok.success());
            let long = ff.length_ms(&video).unwrap();
            assert!(long.abs_diff(8_000) < 100, "{file}: {long}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_stopped_mix_leaves_no_file() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("FFmpeg not found: skipped");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-mix-stop-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("in.mp4");
        let made = ff.tool("ffmpeg").args(["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=25:duration=10", "-c:v", "mpeg4"]).arg(&src).status().unwrap();
        assert!(made.success());
        let mut heard = 0;
        let e = ff.mix(&src, &[], &[], &dir.join("dubbed.mp4"), &mut |_| { heard += 1; false }).unwrap_err();
        assert_eq!((e.kind(), heard), (io::ErrorKind::Interrupted, 1));
        let left: Vec<_> = std::fs::read_dir(&dir).unwrap().flatten().map(|e| e.file_name()).collect();
        assert_eq!(left, ["in.mp4"]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Needs FFmpeg on PATH; skipped without it.
    #[test]
    fn makes_a_720p_h264_proxy_from_a_real_video() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("FFmpeg not found: skipped");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("in.mkv");
        let made = ff
            .tool("ffmpeg")
            .args(["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=1920x1080:rate=25:duration=2", "-f", "lavfi", "-i", "sine=duration=2", "-shortest", "-c:v", "mpeg4"])
            .arg(&src)
            .status()
            .unwrap();
        assert!(made.success());
        let len = ff.length_ms(&src).unwrap();
        assert!((1900..=2100).contains(&len), "{len}");
        let out = dir.join("proxy.mp4");
        let mut seen = vec![];
        ff.make_proxy(&src, &out, &[(0, len)], &mut |p| { seen.push(p); true }).unwrap();
        assert_eq!((seen.first(), seen.last()), (Some(&0), Some(&100)));
        let probe = ff
            .tool("ffprobe")
            .args(["-v", "error", "-show_entries", "stream=codec_name,height", "-of", "csv=p=0"])
            .arg(&out)
            .output()
            .unwrap();
        let text = String::from_utf8_lossy(&probe.stdout);
        assert!(text.contains("h264,720") && text.contains("aac"), "{text}");
        // Index at the front: the moov box comes before mdat.
        let bytes = std::fs::read(&out).unwrap();
        let at = |tag: &[u8]| bytes.windows(4).position(|w| w == tag).unwrap();
        assert!(at(b"moov") < at(b"mdat"));
        assert!(ff.length_ms(&dir.join("nothing.txt")).is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    /// Finding 166: a file with only sound was taken, and failed once the project was made. A song's cover isn't a picture.
    #[test]
    fn a_file_with_only_sound_is_not_a_video() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("skipped: no FFmpeg on PATH");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-only-sound-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (song, cover, album, video) = (dir.join("song.mp4"), dir.join("cover.png"), dir.join("album.mp4"), dir.join("video.mp4"));
        ff.run("make a song", |c| c.args(["-f", "lavfi", "-i", "sine=d=2", "-c:a", "aac"]).arg(&song)).unwrap();
        ff.run("make a cover", |c| c.args(["-f", "lavfi", "-i", "color=red:s=64x64", "-frames:v", "1"]).arg(&cover)).unwrap();
        ff.run("join them", |c| c.arg("-i").arg(&song).arg("-i").arg(&cover).args(["-map", "0", "-map", "1", "-c", "copy", "-disposition:v:0", "attached_pic"]).arg(&album)).unwrap();
        ff.run("make a video", |c| c.args(["-f", "lavfi", "-i", "testsrc=d=2:s=64x64"]).arg(&video)).unwrap();
        for f in [&song, &album] {
            assert_eq!((ff.length_ms(f), ff.only_sound(f)), (None, true), "{}", f.display());
        }
        assert!(ff.length_ms(&video).is_some() && !ff.only_sound(&video));
        assert!(!ff.only_sound(&cover.with_extension("txt")));
        let _ = std::fs::remove_dir_all(dir);
    }

    /// DUB-10: a line's clip is a short, small MP4. Needs FFmpeg on PATH; skipped without it.
    #[test]
    fn a_clip_is_the_span_asked_for_at_480p() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("FFmpeg not found: skipped");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-clip-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("in.mkv");
        let made = ff
            .tool("ffmpeg")
            .args(["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=25:duration=10", "-f", "lavfi", "-i", "sine=duration=10", "-shortest", "-c:v", "mpeg4"])
            .arg(&src)
            .status()
            .unwrap();
        assert!(made.success());
        let out = dir.join("1.mp4");
        ff.clip(&src, &out, 2_000, 5_000).unwrap();
        let len = ff.length_ms(&out).unwrap();
        assert!((2_800..=3_300).contains(&len), "3 s: {len}");
        let probe = ff.tool("ffprobe").args(["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=height", "-of", "csv=p=0"]).arg(&out).output().unwrap();
        assert_eq!(String::from_utf8_lossy(&probe.stdout).trim(), "480");
        let _ = std::fs::remove_dir_all(&dir);
    }
    /// RMS of the sound of `video` in [from, to) ms, from 8 kHz mono samples.
    fn level(ff: &Ffmpeg, video: &Path, from_ms: u64, to_ms: u64) -> f64 {
        let out = ff.tool("ffmpeg").args(["-v", "error", "-i"]).arg(video).args(["-f", "s16le", "-ac", "1", "-ar", "8000", "-"]).output().unwrap();
        let s: Vec<f64> = out.stdout.chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]) as f64 / 32768.0).collect();
        let (a, b) = ((from_ms * 8) as usize, ((to_ms * 8) as usize).min(s.len()));
        (s[a..b].iter().map(|x| x * x).sum::<f64>() / (b - a) as f64).sqrt()
    }

    /// DUB-13: takes go where they belong and the original is turned down around them. Needs FFmpeg.
    #[test]
    fn the_mix_lays_takes_down_and_turns_the_original_down_around_them() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("FFmpeg not found: skipped");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-mix-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let make = |args: &[&str], out: &Path| assert!(ff.tool("ffmpeg").args(["-y", "-v", "error"]).args(args).arg(out).status().unwrap().success());
        let loud = dir.join("loud.mp4");
        make(&["-f", "lavfi", "-i", "testsrc=size=160x120:rate=25:duration=4", "-f", "lavfi", "-i", "sine=f=440:d=4", "-shortest", "-c:v", "libx264", "-c:a", "aac"], &loud);
        let quiet = dir.join("quiet.mp4");
        make(&["-f", "lavfi", "-i", "testsrc=size=160x120:rate=25:duration=4", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "4", "-c:v", "libx264", "-c:a", "aac"], &quiet);
        let tone = dir.join("tone.wav");
        make(&["-f", "lavfi", "-i", "sine=f=880:d=1", "-ac", "1", "-c:a", "pcm_s16le"], &tone);
        let hush = dir.join("hush.wav");
        make(&["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "1", "-c:a", "pcm_s16le"], &hush);

        // A take over silence: sound only where it was laid down.
        let out = dir.join("placed.mp4");
        ff.mix(&quiet, &[(tone.clone(), 2_000)], &[], &out, &mut |_| true).unwrap();
        let len = ff.length_ms(&out).unwrap();
        assert!((3_800..=4_300).contains(&len), "as long as the video: {len}");
        let at = level(&ff, &out, 2_200, 2_800);
        assert!(at > 0.05, "the take plays at 2 s: {at}");
        assert!(level(&ff, &out, 500, 1_500) < 0.01, "nothing before it");
        assert!(level(&ff, &out, 3_300, 3_800) < 0.01, "nothing after it");

        // A silent take over a loud original: turned down by 20 dB in the duck only.
        let out = dir.join("ducked.mp4");
        ff.mix(&loud, &[(hush.clone(), 2_000)], &[(1_900, 3_100, -20.0)], &out, &mut |_| true).unwrap();
        let (outside, inside) = (level(&ff, &out, 500, 1_500), level(&ff, &out, 2_100, 2_900));
        assert!(outside > 0.05, "the original plays: {outside}");
        assert!(inside < outside * 0.2, "turned down: {inside} vs {outside}");

        // Muted: nothing of the original is left there (Jakub, 20 Dec 04:41).
        let out = dir.join("muted.mp4");
        ff.mix(&loud, &[(hush.clone(), 2_000)], &[(1_900, 3_100, f32::NEG_INFINITY)], &out, &mut |_| true).unwrap();
        let inside = level(&ff, &out, 2_100, 2_900);
        assert!(inside < 0.0005, "silent: {inside}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_split_bed_is_the_background_whole_and_the_voices_silent_in_the_cuts() {
        assert_eq!(
            super::split_bed(&[(900, 3_100), (7_900, 9_100)]),
            "[1:a]aformat=channel_layouts=stereo[bg0];\n[2:a]aformat=channel_layouts=stereo,volume=volume=0:enable='between(t,0.900,3.100)+between(t,7.900,9.100)'[bg1];\n"
        );
        assert_eq!(super::split_bed(&[]), "[1:a]aformat=channel_layouts=stereo[bg0];\n[2:a]aformat=channel_layouts=stereo,anull[bg1];\n");
    }

    /// DUB-56: the dubbed video is made from the split sound, not the video's own. Needs FFmpeg.
    #[test]
    fn the_split_mix_keeps_the_background_cuts_the_voices_and_lays_takes_down() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("FFmpeg not found: skipped");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-split-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let make = |args: &[&str], out: &Path| assert!(ff.tool("ffmpeg").args(["-y", "-v", "error"]).args(args).arg(out).status().unwrap().success());
        let video = dir.join("loud.mp4");
        make(&["-f", "lavfi", "-i", "testsrc=size=160x120:rate=25:duration=4", "-f", "lavfi", "-i", "sine=f=440:d=4", "-shortest", "-c:v", "libx264", "-c:a", "aac"], &video);
        let silence = |out: &Path, layout: &str| make(&["-f", "lavfi", "-i", &format!("anullsrc=r=44100:cl={layout}"), "-t", "4", "-c:a", "pcm_s16le"], out);
        let (quiet_bg, voices, quiet_voices, take) = (dir.join("quiet-bg.wav"), dir.join("voices.wav"), dir.join("quiet-voices.wav"), dir.join("take.wav"));
        silence(&quiet_bg, "stereo");
        silence(&quiet_voices, "mono");
        make(&["-f", "lavfi", "-i", "sine=f=880:d=4", "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le"], &voices);
        make(&["-f", "lavfi", "-i", "sine=f=660:d=1", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le"], &take);

        // The voices play, except in the cut. The video's own (loud) sound isn't used.
        let out = dir.join("cut.mp4");
        ff.mix_split(&video, &quiet_bg, &voices, &[(1_000, 2_000)], &[], &out, &mut |_| true).unwrap();
        let len = ff.length_ms(&out).unwrap();
        assert!((3_800..=4_300).contains(&len), "as long as the video: {len}");
        assert!(level(&ff, &out, 200, 800) > 0.05 && level(&ff, &out, 2_300, 3_500) > 0.05, "the voices play outside the cut");
        assert!(level(&ff, &out, 1_100, 1_900) < 0.0005, "and are silent in it");

        // The background plays through the cut, and a take (16 kHz, like a voice laid back in) goes where it belongs.
        let out = dir.join("laid.mp4");
        ff.mix_split(&video, &voices, &quiet_voices, &[(0, 4_000)], &[(take.clone(), 2_000)], &out, &mut |_| true).unwrap();
        let (bed, with_take) = (level(&ff, &out, 500, 1_500), level(&ff, &out, 2_200, 2_800));
        assert!(bed > 0.05, "the background plays: {bed}");
        assert!(with_take > bed * 1.2, "the take is added at 2 s: {with_take} vs {bed}");

        // DUB-128: a take moved to before the video's start is heard from part way in.
        let out = dir.join("early.mp4");
        ff.mix_split(&video, &quiet_bg, &quiet_voices, &[], &[(take.clone(), -400)], &out, &mut |_| true).unwrap();
        assert!(level(&ff, &out, 100, 500) > 0.02 && level(&ff, &out, 700, 900) < 0.0005, "its last 0.6 s");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// DUB-56: the sound to split is 44.1 kHz stereo, and the voices go to 16 kHz mono for the speaker split.
    #[test]
    fn the_sound_is_44_khz_stereo_and_any_sound_goes_to_16_khz_mono() {
        let ff = Ffmpeg::new("");
        if !ff.available() {
            eprintln!("FFmpeg not found: skipped");
            return;
        }
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-sound-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let video = dir.join("v.mp4");
        assert!(ff.tool("ffmpeg").args(["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=1", "-f", "lavfi", "-i", "sine=f=440:d=1", "-shortest"]).arg(&video).status().unwrap().success());
        let (sound, small) = (dir.join("sound.wav"), dir.join("small.wav"));
        ff.sound(&video, &sound).unwrap();
        let b = std::fs::read(&sound).unwrap();
        assert_eq!((u16::from_le_bytes([b[22], b[23]]), u32::from_le_bytes([b[24], b[25], b[26], b[27]])), (2, 44_100));
        ff.speech_of(&sound, &small).unwrap();
        let (samples, rate) = letsdubit_core::wav::read_mono16(&small).unwrap();
        assert_eq!(rate, 16_000);
        assert!((15_000..=17_000).contains(&samples.len()), "{}", samples.len());
        // DUB-215: a part of it, for the word cut at the end of a picked part.
        ff.speech_between(&video, 500, 800, &small).unwrap();
        let (samples, rate) = letsdubit_core::wav::read_mono16(&small).unwrap();
        assert_eq!(rate, 16_000);
        assert!((4_700..=4_900).contains(&samples.len()) && samples.iter().any(|x| x.abs() > 0.05), "{}", samples.len());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// DUB-48: the shipped FFmpeg has no x264 and no -filter_complex_script, so an installed app
    /// couldn't make a playback copy, a clip or an export of any video.
    #[test]
    fn asks_ffmpeg_only_for_what_it_knows() {
        let shipped = Knows::from(" V....D libopenh264          OpenH264 H.264\n V....D h264_nvenc\n", "-filter_complex <graph_description>\n-filter_complex_threads  number\n");
        assert_eq!(shipped.encoder("23", "2500k"), ["-c:v", "libopenh264", "-b:v", "2500k"]);
        assert_eq!(shipped.script(), "-/filter_complex");
        let full = Knows::from(" V....D libx264              libx264 H.264\n V....D libopenh264  OpenH264\n", "-filter_complex_script <filename>  deprecated\n");
        assert_eq!(full.encoder("23", "2500k"), ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23"]);
        assert_eq!(full.script(), "-filter_complex_script");
    }

    /// DUB-48: the same with the FFmpeg that ships, when `pnpm sidecars` has fetched it.
    #[test]
    fn the_shipped_ffmpeg_makes_the_playback_copy_the_clip_and_the_export() {
        let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../desktop/src-tauri/binaries");
        let dir = std::env::temp_dir().join(format!("letsdubit-ff-shipped-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for n in ["ffmpeg", "ffprobe"] {
            let shipped = from.join(format!("{n}-x86_64-pc-windows-msvc.exe"));
            if !shipped.exists() {
                eprintln!("the shipped FFmpeg isn't fetched: skipped");
                return;
            }
            std::fs::copy(shipped, dir.join(format!("{n}.exe"))).unwrap();
        }
        let ff = Ffmpeg::new(&dir);
        let make = |args: &[&str], out: &Path| assert!(ff.tool("ffmpeg").args(["-y", "-v", "error"]).args(args).arg(out).status().unwrap().success());
        let (video, tone) = (dir.join("v.mp4"), dir.join("tone.wav"));
        make(&["-f", "lavfi", "-i", "testsrc=size=160x120:rate=25:duration=4", "-f", "lavfi", "-i", "sine=f=440:d=4", "-shortest"], &video);
        make(&["-f", "lavfi", "-i", "sine=f=880:d=1", "-ac", "1", "-c:a", "pcm_s16le"], &tone);
        let (copy, clip, export) = (dir.join("copy.mp4"), dir.join("clip.mp4"), dir.join("export.mp4"));
        ff.make_proxy(&video, &copy, &[(0, 4_000)], &mut |_| true).unwrap();
        ff.clip(&video, &clip, 1_000, 3_000).unwrap();
        ff.mix(&copy, &[(tone, 2_000)], &[(1_900, 3_100, -20.0)], &export, &mut |_| true).unwrap();
        let codec = ff.tool("ffprobe").args(["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0"]).arg(&export).output().unwrap();
        assert_eq!(String::from_utf8_lossy(&codec.stdout).trim(), "h264", "every browser plays it");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
