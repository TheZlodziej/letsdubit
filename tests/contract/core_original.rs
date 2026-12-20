//! DUB-56: the original sound split into voices and background, and overlapping voices told apart, with fake tools.

use letsdubit_core::detect::Turn;
use letsdubit_core::export::{plan, Plan};
use letsdubit_core::original::{patches, split, Speech, BACKGROUND_FILE, VOICES16_FILE, VOICES_FILE};
use letsdubit_core::ports::{Media, Progress, ProjectStore, Separator, Speakers};
use letsdubit_core::project::Project;
use letsdubit_core::script::{Character, Line, Script};
use letsdubit_core::take::{Take, Takes};
use letsdubit_core::wav::{encode_mono16, read_mono16};
use std::cell::RefCell;
use std::io;
use std::path::{Path, PathBuf};

fn temp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("letsdubit-original-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

struct Disk(PathBuf);
impl ProjectStore for Disk {
    fn list(&self) -> io::Result<Vec<Project>> { unreachable!() }
    fn swap_proxy(&self, _: &str, _: &Path) -> io::Result<()> { unreachable!() }
    fn save(&self, _: &Project) -> io::Result<()> { unreachable!() }
    fn remove(&self, _: &str) -> io::Result<()> { unreachable!() }
    fn copy_in(&self, _: &str, _: &Path) -> io::Result<PathBuf> { unreachable!() }
    fn proxy_path(&self, _: &str) -> PathBuf { self.0.join("proxy.mp4") }
    fn cache_path(&self, _: &str, name: &str) -> PathBuf { self.0.join(name) }
    fn load_script(&self, _: &str) -> io::Result<Script> { unreachable!() }
    fn save_script(&self, _: &str, _: &Script) -> io::Result<()> { unreachable!() }
}

#[derive(Default)]
struct Ffmpeg(RefCell<Vec<String>>);
impl Media for Ffmpeg {
    fn available(&self) -> bool { true }
    fn length_ms(&self, _: &Path) -> Option<u64> { None }
    fn make_proxy(&self, _: &Path, _: &Path, _: &[(u64, u64)], _: &mut dyn FnMut(u8)) -> io::Result<()> { Ok(()) }
    fn picture(&self, _: &Path, _: u64, _: &Path) -> io::Result<()> { Ok(()) }
    fn waveform(&self, _: &Path, _: u32, _: &Path) -> io::Result<()> { Ok(()) }
    fn speech(&self, _: &Path, _: &Path) -> io::Result<()> { unreachable!() }
    fn sound(&self, video: &Path, out: &Path) -> io::Result<()> {
        assert!(video.ends_with("proxy.mp4"));
        self.0.borrow_mut().push("sound".into());
        std::fs::write(out, b"whole")
    }
    fn speech_of(&self, sound: &Path, out: &Path) -> io::Result<()> {
        assert_eq!(std::fs::read(sound)?, b"v", "made from the voices");
        self.0.borrow_mut().push("16k".into());
        std::fs::write(out, b"16k")
    }
}

/// Splits into two steady tones: A at 0.5, B at 0.25 (or silence when `b_quiet`).
#[derive(Default)]
struct Models {
    b_quiet: bool,
    voices: RefCell<u32>,
    /// How many samples each two-speaker split was given.
    spans: RefCell<Vec<usize>>,
}
impl Separator for Models {
    fn voices(&self, sound: &Path, voices: &Path, background: &Path, progress: &mut dyn FnMut(u8)) -> io::Result<()> {
        assert_eq!(std::fs::read(sound)?, b"whole");
        *self.voices.borrow_mut() += 1;
        progress(50);
        std::fs::write(voices, b"v")?;
        std::fs::write(background, b"b")
    }
    fn speakers(&self, wav: &Path, a: &Path, b: &Path) -> io::Result<()> {
        let (samples, rate) = read_mono16(wav)?;
        assert_eq!(rate, 16_000);
        self.spans.borrow_mut().push(samples.len());
        std::fs::write(a, encode_mono16(&vec![0.5; samples.len()], rate))?;
        std::fs::write(b, encode_mono16(&vec![if self.b_quiet { 0.0 } else { 0.25 }; samples.len()], rate))
    }
}

/// The character alone sounds like `alone`; split voice A (0.5) like [1, 0], B like [0, 1].
struct Prints {
    alone: Vec<f32>,
    asked: RefCell<Vec<Vec<(u64, u64)>>>,
}
impl Speakers for Prints {
    fn turns(&self, _: &Path, _: Option<u32>, _: Progress) -> io::Result<Vec<Turn>> { unreachable!() }
    fn print(&self, wav: &Path, spans: &[(u64, u64)]) -> io::Result<Vec<f32>> {
        if wav.ends_with(VOICES16_FILE) {
            self.asked.borrow_mut().push(spans.to_vec());
            return Ok(self.alone.clone());
        }
        let (samples, _) = read_mono16(wav)?;
        Ok(if samples[0] > 0.4 { vec![1.0, 0.0] } else { vec![0.0, 1.0] })
    }
}

fn script() -> Script {
    let c = |id: &str| Character { id: id.into(), name: id.into(), colour: "#A98BFF".into() };
    let l = |id: &str, ch: &str, s: u64, e: u64| Line { id: id.into(), character: Some(ch.into()), start_ms: s, end_ms: e, text: "x".into() };
    Script { characters: vec![c("v"), c("b")], lines: vec![l("1", "v", 0, 4_000), l("2", "b", 1_500, 6_000), l("3", "b", 7_000, 10_000)] }
}
fn speech() -> Speech {
    vec![("1".into(), 1_000, 3_000), ("2".into(), 2_500, 5_000), ("3".into(), 8_000, 9_000)]
}
/// v is dubbed, b keeps the original voice: they speak at once from 2.5 s to 3.1 s.
fn dubbed(script: &Script, speech: &Speech) -> Plan {
    let t = Takes { takes: vec![Take { line: "1".into(), start_ms: 0, length_ms: 4_000, offset_ms: 0, kept: true, line_start_ms: 0, line_end_ms: 4_000 }], later: vec![] };
    plan(script, &t, &|_| None, speech, &[])
}
fn voices16(dir: &Path) -> PathBuf {
    let p = dir.join(VOICES16_FILE);
    std::fs::write(&p, encode_mono16(&vec![0.1; 16_000 * 10], 16_000)).unwrap();
    p
}

#[test]
fn the_sound_is_split_into_voices_and_background_once() {
    let dir = temp("split");
    let (disk, ffmpeg, models) = (Disk(dir.clone()), Ffmpeg::default(), Models::default());
    let mut seen = Vec::new();
    split(&disk, &ffmpeg, &models, "p", &mut |n| seen.push(n)).unwrap();
    for f in [VOICES_FILE, BACKGROUND_FILE, VOICES16_FILE] {
        assert!(dir.join(f).exists(), "{f}");
    }
    assert!(seen.contains(&50) && seen.last() == Some(&100));
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 3, "the whole sound isn't kept");
    split(&disk, &ffmpeg, &models, "p", &mut |_| {}).unwrap();
    assert_eq!((*models.voices.borrow(), ffmpeg.0.borrow().clone()), (1, vec!["sound".to_string(), "16k".to_string()]));
}

/// Jakub, 20 Dec 15:37: "when you keep original voice on a character that overlaps another one that you are dubbing
/// ... the original voice gets cut off".
#[test]
fn the_voice_that_stays_is_laid_back_into_the_overlap() {
    let dir = temp("patch");
    let (s, sp) = (script(), speech());
    let p = dubbed(&s, &sp);
    let (models, prints) = (Models::default(), Prints { alone: vec![1.0, 0.0], asked: RefCell::default() });
    let got = patches(&voices16(&dir), &dir, &s, &sp, &p, &models, &prints, &mut |_| {}).unwrap();
    assert_eq!(got.cuts, vec![(900, 3_100)]);
    assert_eq!(got.laid.iter().map(|(_, at)| *at).collect::<Vec<_>>(), vec![2_500]);
    assert_eq!(*models.spans.borrow(), vec![16 * 2_600], "the overlap and a second each side are split");
    let (laid, rate) = read_mono16(&got.laid[0].0).unwrap();
    assert_eq!((laid.len(), rate, laid[0] > 0.4), (16 * 600, 16_000, true), "only the overlap of voice A, the one like b alone, is laid back");
    assert_eq!(*prints.asked.borrow(), vec![vec![(3_000, 5_000), (8_000, 9_000)]], "b's print is from where only b speaks");
}

#[test]
fn the_other_voice_is_picked_when_it_is_the_one_alike() {
    let dir = temp("patch-b");
    let (s, sp) = (script(), speech());
    let got = patches(&voices16(&dir), &dir, &s, &sp, &dubbed(&s, &sp), &Models::default(), &Prints { alone: vec![0.0, 1.0], asked: RefCell::default() }, &mut |_| {}).unwrap();
    let (laid, _) = read_mono16(&got.laid[0].0).unwrap();
    assert!(laid[0] < 0.4, "voice B");
}

#[test]
fn an_overlap_that_cannot_be_told_apart_keeps_both_voices() {
    let dir = temp("unsure");
    let (s, sp) = (script(), speech());
    let p = dubbed(&s, &sp);
    let got = patches(&voices16(&dir), &dir, &s, &sp, &p, &Models::default(), &Prints { alone: vec![0.7, 0.7], asked: RefCell::default() }, &mut |_| {}).unwrap();
    assert_eq!(got.laid, vec![]);
    assert_eq!(got.cuts, vec![(900, 2_500)], "the overlap isn't cut");
}

#[test]
fn a_character_who_never_speaks_alone_keeps_both_voices_without_splitting() {
    let dir = temp("never-alone");
    let mut s = script();
    s.lines.truncate(2);
    s.lines[0].end_ms = 7_000;
    let sp: Speech = vec![("1".into(), 1_000, 6_000), ("2".into(), 2_500, 5_000)];
    let p = dubbed(&s, &sp);
    let models = Models::default();
    let got = patches(&voices16(&dir), &dir, &s, &sp, &p, &models, &Prints { alone: vec![1.0, 0.0], asked: RefCell::default() }, &mut |_| {}).unwrap();
    assert_eq!((got.laid, models.spans.borrow().len()), (vec![], 0));
    assert_eq!(got.cuts, vec![(900, 2_500), (5_000, 6_100)]);
}

#[test]
fn where_only_the_dubbed_character_speaks_nothing_is_laid_back() {
    let dir = temp("neither");
    let (s, sp) = (script(), speech());
    let models = Models { b_quiet: true, ..Models::default() };
    // The one voice heard (A) is unlike b alone: it's the dubbed character's.
    let got = patches(&voices16(&dir), &dir, &s, &sp, &dubbed(&s, &sp), &models, &Prints { alone: vec![0.0, 1.0], asked: RefCell::default() }, &mut |_| {}).unwrap();
    assert_eq!(got.laid, vec![]);
    assert_eq!(got.cuts, vec![(900, 3_100)]);
}
