//! DUB-111: a cut keeps the split voices of what still plays, with a disk and a video tool made up here.

#[path = "support/ids.rs"]
mod ids;
use ids::named;
use letsdubit_core::clip::Span;
use letsdubit_core::id::Id;
use letsdubit_core::kept::keep;
use letsdubit_core::original::{heard_text, is_heard, is_split, load, to_text, BACKGROUND_FILE, SPEECH_FILE, TAKES_DIR, VOICES16_FILE, VOICES_FILE};
use letsdubit_core::ports::{Media, ProjectStore};
use letsdubit_core::project::Project;
use letsdubit_core::script::Script;
use letsdubit_core::wav::{encode_mono16, read_mono16, read_pcm16, write_pcm16};
use std::io;
use std::path::{Path, PathBuf};

struct Disk(PathBuf);
impl Disk {
    fn new(name: &str) -> Self {
        let d = std::env::temp_dir().join(format!("letsdubit-kept-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(d.join(TAKES_DIR)).unwrap();
        Self(d)
    }
    fn put(&self, name: &str, sound: &[f32]) {
        std::fs::write(self.0.join(name), encode_mono16(sound, RATE)).unwrap();
    }
    fn sound(&self, name: &str) -> Vec<f32> {
        read_mono16(&self.0.join(name)).unwrap().0
    }
    /// As the project folder does when the new copy takes the old one's place.
    fn swap(&self) {
        for f in [VOICES_FILE, BACKGROUND_FILE, VOICES16_FILE, SPEECH_FILE] {
            let _ = std::fs::remove_file(self.0.join(f));
        }
        let _ = std::fs::remove_dir_all(self.0.join(TAKES_DIR));
    }
}
impl ProjectStore for Disk {
    fn list(&self) -> io::Result<Vec<Project>> { unreachable!() }
    fn swap_proxy(&self, _: &str, _: &Path) -> io::Result<()> { unreachable!() }
    fn save(&self, _: &Project) -> io::Result<()> { unreachable!() }
    fn remove(&self, _: &str) -> io::Result<()> { unreachable!() }
    fn copy_in(&self, _: &str, _: &Path, _: &mut dyn FnMut() -> bool) -> io::Result<PathBuf> { unreachable!() }
    fn proxy_path(&self, _: &str) -> PathBuf { self.0.join("proxy.mp4") }
    fn cache_path(&self, _: &str, name: &str) -> PathBuf { self.0.join(name) }
    fn load_script(&self, _: &str) -> io::Result<Script> { unreachable!() }
    fn save_script(&self, _: &str, _: &Script) -> io::Result<()> { unreachable!() }
}

/// The sound of the old copy (`proxy.mp4`) and of the new one.
struct Videos {
    old: Vec<f32>,
    new: Vec<f32>,
}
impl Media for Videos {
    fn available(&self) -> bool { true }
    fn length_ms(&self, _: &Path) -> Option<u64> { None }
    fn make_proxy(&self, _: &Path, _: &Path, _: &[Span], _: &mut dyn FnMut(u8) -> bool) -> io::Result<()> { unreachable!() }
    fn picture(&self, _: &Path, _: u64, _: &Path) -> io::Result<()> { unreachable!() }
    fn waveform(&self, _: &Path, _: u32, _: &Path) -> io::Result<()> { unreachable!() }
    fn speech(&self, video: &Path, out: &Path) -> io::Result<()> {
        std::fs::write(out, encode_mono16(if video.ends_with("proxy.mp4") { &self.old } else { &self.new }, RATE))
    }
}

const RATE: u32 = 16_000;
fn at(ms: u64) -> usize { ms as usize * 16 }

/// Noise, the same each time: no two stretches of it are alike.
fn noise(ms: u64, seed: u32) -> Vec<f32> {
    let mut x = seed;
    (0..at(ms)).map(|_| { x ^= x << 13; x ^= x >> 17; x ^= x << 5; (x as f32 / u32::MAX as f32 - 0.5) * 0.5 }).collect()
}

/// 20 s, split into voices and background; the cut keeps 2 to 8 s and 10 to 20 s, the second part 40 ms late.
const OLD: [Span; 1] = [(0, 20_000)];
const NEW: [Span; 2] = [(2_000, 8_000), (10_000, 20_000)];
const LATE: u64 = 40;

fn cut(sound: &[f32]) -> Vec<f32> {
    [&sound[at(2_000)..at(8_000 + LATE)], &sound[at(10_000)..]].concat()
}

fn project(name: &str) -> (Disk, Vec<f32>, Vec<f32>, Videos) {
    let disk = Disk::new(name);
    let (voices, background) = (noise(20_000, 7), noise(20_000, 99));
    write_pcm16(&disk.0.join(VOICES_FILE), &[voices.clone(), voices.clone()], RATE).unwrap();
    write_pcm16(&disk.0.join(BACKGROUND_FILE), &[background.clone(), background.clone()], RATE).unwrap();
    disk.put(VOICES16_FILE, &voices);
    let speech = vec![(named("a"), 500, 1_500), (named("b"), 3_000, 5_000), (named("c"), 12_000, 12_250)];
    std::fs::write(disk.0.join(SPEECH_FILE), to_text(&speech)).unwrap();
    let old: Vec<f32> = voices.iter().zip(&background).map(|(v, b)| v + b).collect();
    let new = cut(&old);
    (disk, voices, background, Videos { old, new })
}

fn same(a: &[f32], b: &[f32]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(x, y)| (x - y).abs() < 1e-3)
}

#[test]
fn a_cut_keeps_the_voices_of_what_still_plays_where_the_new_video_plays_it() {
    let (disk, voices, background, videos) = project("plays");
    let kept = keep(&disk, &videos, "p", Path::new("proxy.new.mp4"), &OLD, &NEW).unwrap();
    disk.swap();
    kept.put_back(&disk, "p").unwrap();
    assert!(is_split(&disk, "p"));
    let read = |name: &str| read_pcm16(&disk.0.join(name)).unwrap().0;
    for channel in read(VOICES_FILE) {
        assert!(same(&channel, &cut(&voices)));
    }
    assert!(same(&read(BACKGROUND_FILE)[1], &cut(&background)));
    assert!(same(&disk.sound(VOICES16_FILE), &cut(&voices)));
    // Line a was cut out, c is a short word and stays.
    assert_eq!(load(&disk, "p"), vec![(named("b"), 1_000, 3_000), (named("c"), 8_000, 8_250)]);
    assert!(!disk.0.join("kept.part").exists());
    assert!(!is_heard(&disk, "p"));

    // Spans that go out to where the voices are heard are still known as that (DUB-127).
    let (disk, _, _, videos) = project("heard");
    std::fs::write(disk.0.join(SPEECH_FILE), heard_text(&load(&disk, "p"))).unwrap();
    let kept = keep(&disk, &videos, "p", Path::new("proxy.new.mp4"), &OLD, &NEW).unwrap();
    kept.put_back(&disk, "p").unwrap();
    assert!(is_heard(&disk, "p"));
}

#[test]
fn an_overlap_split_before_is_found_under_its_new_time() {
    let (disk, voices, _, videos) = project("overlap");
    // Spoken at once from 13 to 14 s, with a second more on each side; the other one is cut in two, a third cut out.
    let heard = |a: u64, b: u64| &voices[at(a)..at(b)];
    for voice in ["-a", "-b"] {
        disk.put(&format!("{TAKES_DIR}/split-12000-15000{voice}.wav"), heard(12_000, 15_000));
        disk.put(&format!("{TAKES_DIR}/split-6500-9500{voice}.wav"), heard(6_500, 9_500));
        disk.put(&format!("{TAKES_DIR}/split-0-2500{voice}.wav"), heard(0, 2_500));
    }
    let kept = keep(&disk, &videos, "p", Path::new("proxy.new.mp4"), &OLD, &NEW).unwrap();
    disk.swap();
    kept.put_back(&disk, "p").unwrap();
    let mut names: Vec<String> = std::fs::read_dir(disk.0.join(TAKES_DIR)).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
    names.sort();
    assert_eq!(names, ["split-8000-11000-a.wav", "split-8000-11000-b.wav"]);
    // What is at 9 s of the new video, where the two talk, is what its own voices hold there.
    let (split, now) = (disk.sound("original/split-8000-11000-a.wav"), disk.sound(VOICES16_FILE));
    assert_eq!(split.len(), at(3_000));
    assert!(same(&split[at(1_000)..at(2_000)], &now[at(9_000)..at(10_000)]));
}

#[test]
fn the_voices_are_dropped_when_cut_out_video_comes_back_or_the_sound_isnt_the_same() {
    let (disk, _, _, videos) = project("back");
    let back = [(0, 21_000)];
    let kept = keep(&disk, &videos, "p", Path::new("proxy.new.mp4"), &OLD, &back).unwrap();
    disk.swap();
    kept.put_back(&disk, "p").unwrap();
    assert!(!is_split(&disk, "p"));
    assert_eq!(load(&disk, "p").len(), 3, "where the lines are spoken is still known");

    let (disk, _, _, videos) = project("other");
    let other = Videos { new: noise(16_000, 3), ..videos };
    let kept = keep(&disk, &other, "p", Path::new("proxy.new.mp4"), &OLD, &NEW).unwrap();
    disk.swap();
    kept.put_back(&disk, "p").unwrap();
    assert!(!is_split(&disk, "p"));
}
