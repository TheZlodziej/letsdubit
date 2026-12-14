//! DUB-7: downloading the speech model and finding lines, with fake tools.

use dubparty_core::detect::{Turn, Word};
use dubparty_core::ports::{Downloader, Media, Progress, ProjectStore, Speakers, SpeechToText};
use dubparty_core::project::{Project, ProjectState};
use dubparty_core::script::Script;
use dubparty_core::speech::{download_model, find_lines, missing, DetectError, Hints, Step, MODEL};
use std::cell::RefCell;
use std::io;
use std::path::{Path, PathBuf};

fn temp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("dubparty-speech-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

struct Disk {
    dir: PathBuf,
    state: ProjectState,
}
impl ProjectStore for Disk {
    fn list(&self) -> io::Result<Vec<Project>> {
        Ok(vec![Project { id: "p".into(), name: "Pilot".into(), source: "a.mp4".into(), video: "p/original.mp4".into(), state: self.state, length_ms: Some(10_000), edited_ms: 0 }])
    }
    fn save(&self, _: &Project) -> io::Result<()> { Ok(()) }
    fn remove(&self, _: &str) -> io::Result<()> { Ok(()) }
    fn copy_in(&self, _: &str, _: &Path) -> io::Result<PathBuf> { unreachable!() }
    fn proxy_path(&self, _: &str) -> PathBuf { self.dir.join("proxy.mp4") }
    fn cache_path(&self, _: &str, name: &str) -> PathBuf { self.dir.join(name) }
    fn load_script(&self, _: &str) -> io::Result<Script> { Ok(Script::default()) }
    fn save_script(&self, _: &str, _: &Script) -> io::Result<()> { panic!("Find lines must not save") }
}

#[derive(Default)]
struct Ffmpeg(RefCell<u32>);
impl Media for Ffmpeg {
    fn available(&self) -> bool { true }
    fn length_ms(&self, _: &Path) -> Option<u64> { None }
    fn make_proxy(&self, _: &Path, _: &Path, _: u64, _: &mut dyn FnMut(u8)) -> io::Result<()> { Ok(()) }
    fn picture(&self, _: &Path, _: u64, _: &Path) -> io::Result<()> { Ok(()) }
    fn waveform(&self, _: &Path, _: u32, _: &Path) -> io::Result<()> { Ok(()) }
    fn speech(&self, video: &Path, out: &Path) -> io::Result<()> {
        assert!(video.ends_with("proxy.mp4"));
        *self.0.borrow_mut() += 1;
        std::fs::write(out, b"RIFF")
    }
}

struct Whisper(RefCell<Option<String>>);
impl SpeechToText for Whisper {
    fn words(&self, wav: &Path, language: Option<&str>, progress: Progress) -> io::Result<Vec<Word>> {
        assert!(wav.ends_with("speech.wav"));
        *self.0.borrow_mut() = language.map(String::from);
        if !progress(50) {
            return Err(io::Error::new(io::ErrorKind::Interrupted, "stopped"));
        }
        Ok(vec![
            Word { start_ms: 1000, end_ms: 1500, text: "Hold".into() },
            Word { start_ms: 1500, end_ms: 2000, text: "on.".into() },
            Word { start_ms: 2200, end_ms: 2600, text: "No!".into() },
        ])
    }
}

struct Voices(RefCell<Option<u32>>);
impl Speakers for Voices {
    fn turns(&self, _: &Path, count: Option<u32>, progress: Progress) -> io::Result<Vec<Turn>> {
        *self.0.borrow_mut() = count;
        progress(100);
        Ok(vec![Turn { start_ms: 900, end_ms: 2100, speaker: 1 }, Turn { start_ms: 2100, end_ms: 2700, speaker: 0 }])
    }
}

fn with_model(dir: &Path) {
    for f in MODEL {
        let p = dir.join(f.path);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, b"m").unwrap();
    }
}

#[test]
fn find_lines_fills_characters_and_lines_without_saving() {
    let dir = temp("find");
    let models = dir.join("models");
    with_model(&models);
    let disk = Disk { dir: dir.clone(), state: ProjectState::Ready };
    let (ffmpeg, whisper, voices) = (Ffmpeg::default(), Whisper(RefCell::new(None)), Voices(RefCell::new(None)));
    let mut steps = Vec::new();
    let hints = Hints { characters: Some(2), language: Some("en".into()) };
    let s = find_lines(&disk, &ffmpeg, &whisper, &voices, &models, "p", &hints, &mut |st, n| { steps.push((st, n)); true }).unwrap();
    assert_eq!(s.characters.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(), ["Voice 1", "Voice 2"]);
    assert_eq!(s.lines.iter().map(|l| (l.character.as_deref(), l.text.as_str())).collect::<Vec<_>>(), [(Some("v1"), "Hold on."), (Some("v2"), "No!")]);
    assert_eq!((whisper.0.borrow().as_deref(), *voices.0.borrow()), (Some("en"), Some(2)));
    assert_eq!(steps.iter().map(|s| s.0).fold(Vec::new(), |mut v, s| { if v.last() != Some(&s) { v.push(s) } v }), [Step::Sound, Step::Words, Step::Voices, Step::Group]);
    // The sound is made once and kept.
    find_lines(&disk, &ffmpeg, &whisper, &voices, &models, "p", &Hints::default(), &mut |_, _| true).unwrap();
    assert_eq!((*ffmpeg.0.borrow(), whisper.0.borrow().clone(), *voices.0.borrow()), (1, None, None));
}

#[test]
fn find_lines_needs_the_model_and_a_ready_project_and_can_be_stopped() {
    let dir = temp("refuse");
    let models = dir.join("models");
    let (ffmpeg, whisper, voices) = (Ffmpeg::default(), Whisper(RefCell::new(None)), Voices(RefCell::new(None)));
    let ready = Disk { dir: dir.clone(), state: ProjectState::Ready };
    let r = find_lines(&ready, &ffmpeg, &whisper, &voices, &models, "p", &Hints::default(), &mut |_, _| true);
    assert!(matches!(r, Err(DetectError::NoModel)), "{r:?}");
    with_model(&models);
    let copying = Disk { dir: dir.clone(), state: ProjectState::Copying };
    assert!(matches!(find_lines(&copying, &ffmpeg, &whisper, &voices, &models, "p", &Hints::default(), &mut |_, _| true), Err(DetectError::NotReady)));
    assert!(matches!(find_lines(&ready, &ffmpeg, &whisper, &voices, &models, "q", &Hints::default(), &mut |_, _| true), Err(DetectError::Gone)));
    let r = find_lines(&ready, &ffmpeg, &whisper, &voices, &models, "p", &Hints::default(), &mut |st, _| st != Step::Words);
    assert!(matches!(r, Err(DetectError::Stopped)), "{r:?}");
}

struct Net {
    got: RefCell<Vec<String>>,
    fail: Option<&'static str>,
}
impl Downloader for Net {
    fn fetch(&self, url: &str, out: &Path, progress: &mut dyn FnMut(u64, u64) -> bool) -> io::Result<()> {
        if self.fail.is_some_and(|f| url.contains(f)) {
            return Err(io::Error::other("offline"));
        }
        self.got.borrow_mut().push(url.into());
        let size = MODEL.iter().find(|f| f.url == url).unwrap().bytes;
        progress(size / 2, size);
        std::fs::write(out, b"data")
    }
    fn unpack(&self, archive: &Path, dir: &Path) -> io::Result<()> {
        assert!(archive.to_string_lossy().ends_with(".tar.bz2.part"));
        let m = dir.join("sherpa-onnx-pyannote-segmentation-3-0");
        std::fs::create_dir_all(&m)?;
        std::fs::write(m.join("model.onnx"), b"seg")
    }
}

#[test]
fn the_model_downloads_once_and_a_failed_file_is_fetched_again() {
    let dir = temp("download");
    let net = Net { got: RefCell::new(vec![]), fail: Some("campplus") };
    let mut seen = Vec::new();
    assert!(download_model(&net, &dir, &mut |n| { seen.push(n); true }).is_err());
    assert_eq!(missing(&dir).iter().map(|f| f.path).collect::<Vec<_>>(), [MODEL[2].path]);
    assert!(seen.windows(2).all(|w| w[0] <= w[1]) && !seen.is_empty());
    let net = Net { got: RefCell::new(vec![]), fail: None };
    download_model(&net, &dir, &mut |_| true).unwrap();
    assert_eq!(*net.got.borrow(), [MODEL[2].url]);
    assert!(missing(&dir).is_empty());
    assert!(!dir.join("sherpa-onnx-pyannote-segmentation-3-0.tar.bz2.part").exists());
}
