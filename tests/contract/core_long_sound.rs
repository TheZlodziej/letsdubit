//! DUB-191: Record and export of a two-hour video took the app to 7 GB, because its whole sound was read at once.
//! Alone in its file: it counts the memory of the whole program.

#[path = "support/ids.rs"]
mod ids;
use ids::named;
use letsdubit_core::id::Id;
use letsdubit_core::original::{bed, ducked_background, without, BACKGROUND_FILE, TAKES_DIR, VOICES_FILE};
use letsdubit_core::ports::ProjectStore;
use letsdubit_core::project::Project;
use letsdubit_core::script::{Character, Line, Script};
use letsdubit_core::wav::{WavReader, WavWriter};
use std::alloc::{GlobalAlloc, Layout, System};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

struct Counted;
static NOW: AtomicUsize = AtomicUsize::new(0);
static MOST: AtomicUsize = AtomicUsize::new(0);
// SAFETY: the system's own allocator does the work.
unsafe impl GlobalAlloc for Counted {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        MOST.fetch_max(NOW.fetch_add(l.size(), Relaxed) + l.size(), Relaxed);
        unsafe { System.alloc(l) }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        NOW.fetch_sub(l.size(), Relaxed);
        unsafe { System.dealloc(p, l) }
    }
}
#[global_allocator]
static MEMORY: Counted = Counted;

struct Disk(PathBuf);
impl ProjectStore for Disk {
    fn list(&self) -> io::Result<Vec<Project>> { unreachable!() }
    fn swap_proxy(&self, _: &str, _: &Path) -> io::Result<()> { unreachable!() }
    fn save(&self, _: &Project) -> io::Result<()> { unreachable!() }
    fn remove(&self, _: &str) -> io::Result<()> { unreachable!() }
    fn copy_in(&self, _: &str, _: &Path, _: &mut dyn FnMut() -> bool) -> io::Result<PathBuf> { unreachable!() }
    fn proxy_path(&self, _: &str) -> PathBuf { unreachable!() }
    fn cache_path(&self, _: &str, name: &str) -> PathBuf { self.0.join(name) }
    fn load_script(&self, _: &str) -> io::Result<Script> { unreachable!() }
    fn save_script(&self, _: &str, _: &Script) -> io::Result<()> { unreachable!() }
}

const RATE: u32 = 44_100;

/// A second at a time, so making the files takes no memory either.
fn tone(path: &Path, secs: u64, loud: f32) {
    let mut out = WavWriter::create(path, 2, RATE, secs as usize * RATE as usize).unwrap();
    let second: Vec<f32> = (0..RATE).map(|i| loud * (std::f32::consts::TAU * 1_000.0 * i as f32 / RATE as f32).sin()).collect();
    let second = [second.clone(), second];
    for _ in 0..secs {
        out.write(&second).unwrap();
    }
    out.finish().unwrap();
}

/// The loudest sample of each 100 ms from `from` to `to` seconds.
fn levels(path: &Path, from: usize, to: usize) -> Vec<f32> {
    let mut wav = WavReader::open(path).unwrap();
    assert_eq!((wav.channels(), wav.rate, wav.frames), (2, RATE, 180 * RATE as usize));
    let sound = wav.read(from * RATE as usize, to * RATE as usize).unwrap();
    sound[1].chunks(RATE as usize / 10).map(|c| c.iter().fold(0.0, |m, x| x.abs().max(m))).collect()
}

#[test]
fn a_long_sound_is_worked_on_in_parts_that_leave_no_seams() {
    let dir = std::env::temp_dir().join(format!("letsdubit-long-sound-{}", std::process::id()));
    std::fs::create_dir_all(dir.join(TAKES_DIR)).unwrap();
    // 3 minutes: 32 MB a file, 63 MB as samples.
    tone(&dir.join(VOICES_FILE), 180, 0.2);
    tone(&dir.join(BACKGROUND_FILE), 180, 0.1);
    // v speaks from 20 to 40 s, b from 60 to 80 s: longer than a part, whatever that is.
    let line = |id: &str, who: &str, from: u64| Line { id: named(id), character: Some(named(who)), start_ms: from, end_ms: from + 20_000, text: "x".into() };
    let person = |id: &str| Character { id: named(id), name: id.into(), colour: "#A98BFF".into() };
    let script = Script { characters: vec![person("v"), person("b")], lines: vec![line("1", "v", 20_000), line("2", "b", 60_000)] };
    let index: String = script.lines.iter().map(|l| format!("{}\t{}\t{}\t{}\n", l.id, l.start_ms, l.end_ms, l.character.unwrap())).collect();
    std::fs::write(dir.join(TAKES_DIR).join("index.txt"), index).unwrap();
    for n in ["001.wav", "002.wav"] {
        tone(&dir.join(TAKES_DIR).join(n), 20, 0.2);
    }
    let disk = Disk(dir.clone());
    let (voices, music, both) = (dir.join("bed.wav"), dir.join("ducked.wav"), dir.join("without.wav"));
    // v is dubbed.
    let stays = |l: &Id| *l == named("2");
    let before = NOW.load(Relaxed);
    MOST.store(before, Relaxed);
    bed(&disk, "p", &script, &stays, &voices).unwrap();
    ducked_background(&disk, "p", &script, &stays, &music).unwrap();
    without(&disk, "p", &script, &named("v"), &both).unwrap();
    let most = (MOST.load(Relaxed) - before) / 1_000_000;
    assert!(most < 20, "{most} MB");

    let near = |file: &Path, from, to, want: f32, off: f32| {
        let got = levels(file, from, to);
        assert!(got.iter().all(|x| (x - want).abs() < off), "{} from {from} s: {got:?}", file.display());
    };
    near(&voices, 0, 20, 0.2, 0.001);
    near(&voices, 21, 39, 0.0, 0.001);
    // With b's take in it, every sample after v's line is as it was.
    let after = |file: &Path| WavReader::open(file).unwrap().read(41 * RATE as usize, 180 * RATE as usize).unwrap();
    let (was, is) = (after(&dir.join(VOICES_FILE)), after(&voices));
    assert!(was.iter().flatten().zip(is.iter().flatten()).all(|(a, b)| (a - b).abs() < 0.0001));
    near(&music, 0, 19, 0.1, 0.001);
    near(&music, 21, 39, 0.003, 0.001);
    near(&music, 41, 180, 0.1, 0.001);
    near(&both, 21, 39, 0.025, 0.002);
    near(&both, 41, 180, 0.3, 0.001);
    std::fs::remove_dir_all(dir).unwrap();
}
