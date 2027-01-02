//! DUB-7: downloading the speech model and finding lines when a project is made, with fake tools.

use letsdubit_core::detect::{Turn, Word};
use letsdubit_core::ports::{Clock, Downloader, Language, Media, Progress, ProjectStore, Random, Speakers, SpeechToText};
use letsdubit_core::project::{Project, ProjectState, Then};
use letsdubit_core::script::{Line, Script};
use letsdubit_core::speech::{download_model, find_again, find_and_save, missing, Changes, DetectError, Hints, Step, MODEL};
use std::cell::RefCell;
use std::sync::Mutex;
use std::io;
use std::path::{Path, PathBuf};

fn temp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("letsdubit-speech-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// Remembers each state saved and the script.
struct Disk {
    dir: PathBuf,
    states: RefCell<Vec<ProjectState>>,
    script: RefCell<Option<Script>>,
}
impl Disk {
    fn new(dir: &Path) -> Self {
        Disk { dir: dir.into(), states: RefCell::default(), script: RefCell::default() }
    }
}
fn project(state: ProjectState) -> Project {
    Project { id: "p".into(), name: "Pilot".into(), source: "a.mp4".into(), video: "p/original.mp4".into(), state, length_ms: Some(10_000), edited_ms: 0, link: None, clip: None, origin: None, muted: vec![], find: None }
}
struct Now;
impl Clock for Now {
    fn now_ms(&self) -> u64 { 5 }
}
/// Hands out 0, 1, 2, … so every id differs.
struct Counting(u8);
impl Random for Counting {
    fn fill(&mut self, buf: &mut [u8]) {
        for b in buf {
            *b = self.0;
            self.0 = self.0.wrapping_add(1);
        }
    }
}
impl ProjectStore for Disk {
    fn list(&self) -> io::Result<Vec<Project>> { unreachable!() }
    fn swap_proxy(&self, _: &str, _: &Path) -> io::Result<()> { unreachable!() }
    fn save(&self, p: &Project) -> io::Result<()> {
        self.states.borrow_mut().push(p.state);
        Ok(())
    }
    fn remove(&self, _: &str) -> io::Result<()> { Ok(()) }
    fn copy_in(&self, _: &str, _: &Path, _: &mut dyn FnMut() -> bool) -> io::Result<PathBuf> { unreachable!() }
    fn proxy_path(&self, _: &str) -> PathBuf { self.dir.join("proxy.mp4") }
    fn cache_path(&self, _: &str, name: &str) -> PathBuf { self.dir.join(name) }
    fn load_script(&self, _: &str) -> io::Result<Script> { Ok(Script::default()) }
    fn save_script(&self, _: &str, s: &Script) -> io::Result<()> {
        *self.script.borrow_mut() = Some(s.clone());
        Ok(())
    }
}

#[derive(Default)]
struct Ffmpeg(RefCell<u32>);
impl Media for Ffmpeg {
    fn available(&self) -> bool { true }
    fn length_ms(&self, _: &Path) -> Option<u64> { None }
    fn make_proxy(&self, _: &Path, _: &Path, _: &[(u64, u64)], _: &mut dyn FnMut(u8) -> bool) -> io::Result<()> { Ok(()) }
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
    fn languages(&self) -> Vec<Language> { vec![] }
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
            // A laugh Whisper wrote down (DUB-30), and a tag that isn't one.
            Word { start_ms: 2700, end_ms: 3500, text: "(laughs".into() },
            Word { start_ms: 3500, end_ms: 4200, text: "loudly)".into() },
            Word { start_ms: 4200, end_ms: 4400, text: "[Music]".into() },
        ])
    }
}

/// Whether it was asked for the turns.
struct Voices(RefCell<bool>);
impl Speakers for Voices {
    fn turns(&self, _: &Path, progress: Progress) -> io::Result<Vec<Turn>> {
        *self.0.borrow_mut() = true;
        progress(100);
        Ok(vec![Turn { start_ms: 900, end_ms: 2100, speaker: 1 }, Turn { start_ms: 2100, end_ms: 2700, speaker: 0 }])
    }
}

fn with_model(dir: &Path) {
    for f in MODEL.into_iter().chain(letsdubit_core::speech::SPLIT) {
        let p = dir.join(f.path);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::File::create(p).unwrap().set_len(f.size).unwrap();
    }
}

/// Jakub, 17 Dec 13:18: "after detecting a line, add a second on each side [start and end] (just to make it easier
/// to dub)". Never before the start of the video, and 0.3 s into somebody else's speech at most (DUB-215).
#[test]
fn found_lines_get_a_second_more_on_each_side() {
    let dir = temp("pad");
    let models = dir.join("models");
    with_model(&models);
    let disk = Disk::new(&dir);
    let (ffmpeg, whisper, voices) = (Ffmpeg::default(), Whisper(RefCell::new(None)), Voices(RefCell::new(false)));
    let hints = Hints { characters: Some(2), language: Some("en".into()), ..Hints::default() };
    find_and_save(&disk, &ffmpeg, &whisper, &voices, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &hints, Then::Done, &mut |_, _| true).unwrap();
    let s = disk.script.borrow().clone().unwrap();
    assert_eq!(s.lines.iter().map(|l| (l.text.as_str(), l.start_ms, l.end_ms)).collect::<Vec<_>>(), [("Hold on.", 0, 2450), ("No! *laughs*", 1750, 5200)]);
}

/// DUB-56: where each line is really spoken is kept, so Export cuts only that out of the original voices.
#[test]
fn where_each_found_line_is_spoken_is_saved_before_the_second_is_added() {
    let dir = temp("speech-spans");
    let models = dir.join("models");
    with_model(&models);
    let disk = Disk::new(&dir);
    let (ffmpeg, whisper, voices) = (Ffmpeg::default(), Whisper(RefCell::new(None)), Voices(RefCell::new(false)));
    let hints = Hints { characters: Some(2), language: Some("en".into()), ..Hints::default() };
    find_and_save(&disk, &ffmpeg, &whisper, &voices, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &hints, Then::Done, &mut |_, _| true).unwrap();
    let s = disk.script.borrow().clone().unwrap();
    let saved = letsdubit_core::original::from_text(&std::fs::read_to_string(dir.join(letsdubit_core::original::SPEECH_FILE)).unwrap());
    // Out to where the voice is heard (DUB-127): the words are at 1000 to 2000 and from 2200.
    assert_eq!(saved, vec![(s.lines[0].id.clone(), 850, 2150), (s.lines[1].id.clone(), 2050, 4200)]);
    assert!(letsdubit_core::original::is_heard(&disk, "p"));
}

#[test]
fn a_new_project_finds_its_characters_and_lines_saves_them_and_is_ready() {
    let dir = temp("find");
    let models = dir.join("models");
    with_model(&models);
    let disk = Disk::new(&dir);
    let (ffmpeg, whisper, voices) = (Ffmpeg::default(), Whisper(RefCell::new(None)), Voices(RefCell::new(false)));
    let mut steps = Vec::new();
    let hints = Hints { characters: Some(2), language: Some("en".into()), ..Hints::default() };
    let p = find_and_save(&disk, &ffmpeg, &whisper, &voices, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &hints, Then::Done, &mut |st, n| { steps.push((st, n)); true }).unwrap();
    assert_eq!((p.state, p.edited_ms), (ProjectState::Ready, 5));
    assert_eq!(*disk.states.borrow(), [ProjectState::Finding, ProjectState::Ready]);
    let s = disk.script.borrow().clone().unwrap();
    assert_eq!(s.characters.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(), ["Person 1", "Person 2"]);
    // The laugh right after "No!", same voice, joins its line; [Music] is left out (DUB-30).
    let who = |l: &Line| l.character.and_then(|c| s.characters.iter().position(|x| x.id == c));
    assert_eq!(s.lines.iter().map(|l| (who(l), l.start_ms, l.end_ms, l.text.as_str())).collect::<Vec<_>>(),
        [(Some(0), 0, 2450, "Hold on."), (Some(1), 1750, 5200, "No! *laughs*")]);
    assert_eq!((whisper.0.borrow().as_deref(), *voices.0.borrow()), (Some("en"), true));
    assert_eq!(steps.iter().map(|s| s.0).fold(Vec::new(), |mut v, s| { if v.last() != Some(&s) { v.push(s) } v }), [Step::Sound, Step::Words, Step::Voices, Step::Group]);
    // The sound is made once and kept.
    find_and_save(&disk, &ffmpeg, &whisper, &voices, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &Hints::default(), Then::Done, &mut |_, _| true).unwrap();
    assert_eq!((*ffmpeg.0.borrow(), whisper.0.borrow().clone(), *voices.0.borrow()), (1, None, true));
}

#[test]
fn it_needs_the_model_and_the_playback_copy_and_a_stop_leaves_the_project_unfinished() {
    let dir = temp("refuse");
    let models = dir.join("models");
    let (ffmpeg, whisper, voices) = (Ffmpeg::default(), Whisper(RefCell::new(None)), Voices(RefCell::new(false)));
    let disk = Disk::new(&dir);
    let r = find_and_save(&disk, &ffmpeg, &whisper, &voices, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &Hints::default(), Then::Done, &mut |_, _| true);
    assert!(matches!(r, Err(DetectError::NoModel)), "{r:?}");
    with_model(&models);
    let r = find_and_save(&disk, &ffmpeg, &whisper, &voices, &Now, &mut Counting(0), &models, project(ProjectState::Copying), &Hints::default(), Then::Done, &mut |_, _| true);
    assert!(matches!(r, Err(DetectError::NotReady)), "{r:?}");
    assert!(disk.states.borrow().is_empty(), "a refusal changes nothing");
    let r = find_and_save(&disk, &ffmpeg, &whisper, &voices, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &Hints::default(), Then::Done, &mut |st, _| st != Step::Words);
    assert!(matches!(r, Err(DetectError::Stopped)), "{r:?}");
    assert_eq!(*disk.states.borrow(), [ProjectState::Finding, ProjectState::Unfinished]);
    assert!(disk.script.borrow().is_none());
}

/// Finding 84: making the voice prints takes a while, and nothing asked for a Stop meanwhile.
#[test]
fn a_stop_while_the_voices_are_told_apart_ends_it() {
    struct Slow;
    impl Speakers for Slow {
        fn turns(&self, _: &Path, _: Progress) -> io::Result<Vec<Turn>> { Ok(vec![Turn { start_ms: 900, end_ms: 2100, speaker: 0 }]) }
        fn prints(&self, _: &Path, turns: &[Turn], progress: Progress) -> io::Result<Vec<Option<Vec<f32>>>> {
            for n in 0..100 {
                if !progress(n) {
                    return Err(io::ErrorKind::Interrupted.into());
                }
            }
            panic!("not stopped at any of {} prints", turns.len());
        }
    }
    let dir = temp("stop-prints");
    let models = dir.join("models");
    with_model(&models);
    let disk = Disk::new(&dir);
    let r = find_and_save(&disk, &Ffmpeg::default(), &Whisper(RefCell::new(None)), &Slow, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &Hints::default(), Then::Done, &mut |st, n| !(st == Step::Group && n >= 3));
    assert!(matches!(r, Err(DetectError::Stopped)), "{r:?}");
    assert!(disk.script.borrow().is_none());
}

/// DUB-61, Jakub, 21 Dec: "I gave it ... even number of people in it and it recognized it bad". The sentences are
/// joined by their voice prints into as many people as the host said.
#[test]
fn the_number_of_characters_the_host_gives_groups_the_voices_by_their_prints() {
    #[derive(Default)]
    struct Three(std::cell::RefCell<Vec<u64>>);
    impl SpeechToText for Three {
        fn languages(&self) -> Vec<Language> { vec![] }
        fn words(&self, _: &Path, _: Option<&str>, _: Progress) -> io::Result<Vec<Word>> {
            Ok([(1000, "One."), (3000, "Two."), (5000, "Three.")].map(|(at, text)| Word { start_ms: at, end_ms: at + 900, text: text.into() }).into())
        }
    }
    impl Speakers for Three {
        fn turns(&self, _: &Path, _: Progress) -> io::Result<Vec<Turn>> {
            Ok([(0, 7), (1000, 0), (3000, 1), (5000, 2)].map(|(at, speaker)| Turn { start_ms: at, end_ms: at + 900, speaker }).into())
        }
        // A print is slow to make, so each sentence's is made once (DUB-77).
        fn prints(&self, _: &Path, turns: &[Turn], _: Progress) -> io::Result<Vec<Option<Vec<f32>>>> {
            for t in turns {
                assert!(!self.0.borrow().contains(&t.start_ms), "a second print of the turn at {}", t.start_ms);
                self.0.borrow_mut().push(t.start_ms);
            }
            Ok(turns.iter().map(|t| Some(self.of(t.start_ms))).collect())
        }
    }
    impl Three {
        fn of(&self, at: u64) -> Vec<f32> {
            match at { 0 => vec![0.0, 0.0, 1.0], 1000 => vec![1.0, 0.0, 0.0], 3000 => vec![0.0, 1.0, 0.0], _ => vec![0.4, 0.1, 0.9] }
        }
    }
    let said_by = |characters: Option<u32>| {
        let dir = temp(&format!("count-{characters:?}"));
        let models = dir.join("models");
        with_model(&models);
        let disk = Disk::new(&dir);
        let hints = Hints { characters, ..Hints::default() };
        find_and_save(&disk, &Ffmpeg::default(), &Three::default(), &Three::default(), &Now, &mut Counting(0), &models, project(ProjectState::Ready), &hints, Then::Done, &mut |_, _| true).unwrap();
        let s = disk.script.borrow().clone().unwrap();
        let who = |l: &Line| format!("v{}", 1 + s.characters.iter().position(|c| Some(c.id) == l.character).unwrap());
        (s.characters.len(), s.lines.iter().map(|l| (who(l), l.text.clone())).collect::<Vec<_>>())
    };
    let line = |who: &str, text: &str| (who.to_string(), text.to_string());
    assert_eq!(said_by(Some(2)), (2, vec![line("v1", "One."), line("v2", "Two."), line("v1", "Three.")]));
    assert_eq!(said_by(Some(3)).0, 3);
}

#[test]
fn a_video_where_nobody_speaks_is_ready_with_no_lines() {
    struct Quiet;
    impl SpeechToText for Quiet {
        fn languages(&self) -> Vec<Language> { vec![] }
        fn words(&self, _: &Path, _: Option<&str>, _: Progress) -> io::Result<Vec<Word>> { Ok(vec![]) }
    }
    impl Speakers for Quiet {
        fn turns(&self, _: &Path, _: Progress) -> io::Result<Vec<Turn>> { Ok(vec![]) }
    }
    let dir = temp("quiet");
    let models = dir.join("models");
    with_model(&models);
    let disk = Disk::new(&dir);
    let p = find_and_save(&disk, &Ffmpeg::default(), &Quiet, &Quiet, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &Hints::default(), Then::Done, &mut |_, _| true).unwrap();
    assert_eq!(p.state, ProjectState::Ready);
    assert_eq!(disk.script.borrow().clone().unwrap(), Script::default());
}

/// Finding 85: its voices are made next, and an app closed before that has a project to try again.
#[test]
fn with_more_to_do_the_found_project_is_not_ready_on_the_disk_yet() {
    let dir = temp("more");
    let models = dir.join("models");
    with_model(&models);
    let (whisper, voices) = (Whisper(RefCell::new(None)), Voices(RefCell::new(false)));
    let disk = Disk::new(&dir);
    let p = find_and_save(&disk, &Ffmpeg::default(), &whisper, &voices, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &Hints::default(), Then::More, &mut |_, _| true).unwrap();
    assert_eq!(p.state, ProjectState::Ready);
    assert_eq!(*disk.states.borrow(), [ProjectState::Finding, ProjectState::Finding]);
}

/// DUB-124: a video without sound has silence for its sound, where Whisper makes words up.
#[test]
fn a_video_without_sound_is_ready_with_no_lines_and_no_model_hears_it() {
    struct Silence;
    impl Media for Silence {
        fn available(&self) -> bool { true }
        fn length_ms(&self, _: &Path) -> Option<u64> { None }
        fn make_proxy(&self, _: &Path, _: &Path, _: &[(u64, u64)], _: &mut dyn FnMut(u8) -> bool) -> io::Result<()> { Ok(()) }
        fn picture(&self, _: &Path, _: u64, _: &Path) -> io::Result<()> { Ok(()) }
        fn waveform(&self, _: &Path, _: u32, _: &Path) -> io::Result<()> { Ok(()) }
        fn speech(&self, _: &Path, out: &Path) -> io::Result<()> {
            std::fs::write(out, letsdubit_core::wav::encode_mono16(&[0.0; 16_000], 16_000))
        }
    }
    let dir = temp("no-sound");
    let models = dir.join("models");
    with_model(&models);
    let disk = Disk::new(&dir);
    let (whisper, voices) = (Whisper(RefCell::new(None)), Voices(RefCell::new(false)));
    let hints = Hints { characters: None, language: Some("en".into()), ..Hints::default() };
    let p = find_and_save(&disk, &Silence, &whisper, &voices, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &hints, Then::Done, &mut |_, _| true).unwrap();
    assert_eq!(p.state, ProjectState::Ready);
    assert_eq!(disk.script.borrow().clone().unwrap(), Script::default());
    assert_eq!((whisper.0.borrow().clone(), *voices.0.borrow()), (None, false));
}

/// DUB-215, V11: Regenerate on a video where nothing is found threw every line away.
#[test]
fn finding_no_lines_again_keeps_the_old_ones() {
    struct Nothing;
    impl SpeechToText for Nothing {
        fn languages(&self) -> Vec<Language> { vec![] }
        fn words(&self, _: &Path, _: Option<&str>, _: Progress) -> io::Result<Vec<Word>> { Ok(vec![]) }
    }
    let dir = temp("again-nothing");
    let models = dir.join("models");
    with_model(&models);
    let disk = Disk::new(&dir);
    let spans = dir.join(letsdubit_core::original::SPEECH_FILE);
    std::fs::write(&spans, "the old ones").unwrap();
    let before = Project { muted: vec![letsdubit_core::id::Id::new(&mut Counting(9))], ..project(ProjectState::Ready) };
    let voices = Voices(RefCell::new(false));
    let after = find_again(&disk, &Ffmpeg::default(), &Nothing, &voices, &Now, &mut Counting(0), &models, before.clone(), &Hints::default(), &mut |_, _| true).unwrap();
    assert_eq!(after, before);
    assert!(disk.script.borrow().is_none() && disk.states.borrow().is_empty());
    assert_eq!(std::fs::read_to_string(&spans).unwrap(), "the old ones");
}

/// DUB-215, V25: the last word of a picked part was cut in its middle, and written down as another one. It's heard with
/// up to 2 s of what follows in the video, and what is said there is left out.
#[test]
fn the_end_of_a_picked_part_is_heard_with_what_follows_it() {
    struct Longer(u64, RefCell<Vec<(u64, u64)>>);
    impl Media for Longer {
        fn available(&self) -> bool { true }
        fn length_ms(&self, _: &Path) -> Option<u64> { Some(self.0) }
        fn make_proxy(&self, _: &Path, _: &Path, _: &[(u64, u64)], _: &mut dyn FnMut(u8) -> bool) -> io::Result<()> { Ok(()) }
        fn picture(&self, _: &Path, _: u64, _: &Path) -> io::Result<()> { Ok(()) }
        fn waveform(&self, _: &Path, _: u32, _: &Path) -> io::Result<()> { Ok(()) }
        fn speech(&self, _: &Path, out: &Path) -> io::Result<()> {
            std::fs::write(out, letsdubit_core::wav::encode_mono16(&[0.5; 160_000], 16_000))
        }
        fn speech_between(&self, video: &Path, from_ms: u64, to_ms: u64, out: &Path) -> io::Result<()> {
            assert!(video.ends_with("original.mp4"));
            self.1.borrow_mut().push((from_ms, to_ms));
            std::fs::write(out, letsdubit_core::wav::encode_mono16(&vec![0.5; (to_ms - from_ms) as usize * 16], 16_000))
        }
    }
    /// How long the sound it heard was, in ms.
    struct Hears(RefCell<usize>);
    impl SpeechToText for Hears {
        fn languages(&self) -> Vec<Language> { vec![] }
        fn words(&self, wav: &Path, _: Option<&str>, _: Progress) -> io::Result<Vec<Word>> {
            *self.0.borrow_mut() = letsdubit_core::wav::read_mono16(wav)?.0.len() / 16;
            let w = |start_ms, end_ms, text: &str| Word { start_ms, end_ms, text: text.into() };
            Ok(vec![w(9000, 9500, "Good"), w(9500, 10_300, "evening."), w(10_400, 11_000, "Later.")])
        }
    }
    struct AtTheEnd;
    impl Speakers for AtTheEnd {
        fn turns(&self, _: &Path, _: Progress) -> io::Result<Vec<Turn>> { Ok(vec![Turn { start_ms: 9000, end_ms: 10_000, speaker: 0 }]) }
    }
    let models = temp("longer").join("models");
    with_model(&models);
    // The video goes on for long, for 0.5 s, and not at all: then it's heard as it is.
    for (length, heard, asked) in [(60_000, 12_000, vec![(30_000, 32_000)]), (30_500, 10_500, vec![(30_000, 30_500)]), (30_000, 10_000, vec![])] {
        let dir = temp("longer-disk");
        let disk = Disk::new(&dir);
        let (media, hears) = (Longer(length, RefCell::default()), Hears(RefCell::new(0)));
        let p = Project { clip: Some(letsdubit_core::clip::Clip { source_ms: length, parts: vec![(20_000, 30_000)] }), ..project(ProjectState::Ready) };
        find_and_save(&disk, &media, &hears, &AtTheEnd, &Now, &mut Counting(0), &models, p, &Hints::default(), Then::Done, &mut |_, _| true).unwrap();
        assert_eq!((*hears.0.borrow(), media.1.borrow().clone()), (heard, asked));
        let s = disk.script.borrow().clone().unwrap();
        assert_eq!(s.lines.iter().map(|l| (l.text.as_str(), l.end_ms)).collect::<Vec<_>>(), [("Good evening.", 10_000)]);
        assert!(!dir.join("speech.longer.wav").exists());
    }
}

struct Net {
    got: Mutex<Vec<String>>,
    fail: Option<&'static str>,
}
impl Downloader for Net {
    fn fetch(&self, url: &str, out: &Path, progress: &mut dyn FnMut(u64, u64) -> bool) -> io::Result<()> {
        if self.fail.is_some_and(|f| url.contains(f)) {
            return Err(io::Error::other("offline"));
        }
        self.got.lock().unwrap().push(url.into());
        let file = *MODEL.iter().chain(&letsdubit_core::speech::SPLIT).find(|f| f.url == url).unwrap();
        progress(file.bytes / 2, file.bytes);
        std::fs::File::create(out)?.set_len(file.bytes)
    }
    fn unpack(&self, archive: &Path, dir: &Path) -> io::Result<()> {
        assert!(archive.to_string_lossy().ends_with(".tar.bz2.part"));
        let m = dir.join("sherpa-onnx-pyannote-segmentation-3-0");
        std::fs::create_dir_all(&m)?;
        std::fs::File::create(m.join("model.onnx"))?.set_len(MODEL[1].size)
    }
}

#[test]
fn the_model_downloads_once_and_a_failed_file_is_fetched_again() {
    let dir = temp("download");
    let net = Net { got: Mutex::new(vec![]), fail: Some("campplus") };
    let seen: Mutex<Vec<(String, u64)>> = Mutex::default();
    let err = download_model(&net, &dir, &|path, done| { seen.lock().unwrap().push((path.into(), done)); true }).unwrap_err();
    // What went wrong with the one file, not the "stopped" of the others.
    assert_eq!(err.to_string(), "offline");
    assert!(missing(&dir).iter().any(|f| f.path == MODEL[2].path));
    // Jakub, 20 Dec 20:15: "I thought it would update it live (either percentage of each ...": each file reports its
    // own bytes, and all of them only once it's under its name.
    let seen = seen.into_inner().unwrap();
    assert!(!seen.is_empty() && seen.iter().all(|(p, _)| p != MODEL[2].path));
    for f in MODEL.iter().chain(&letsdubit_core::speech::SPLIT) {
        assert_eq!(seen.contains(&(f.path.to_string(), f.bytes)), dir.join(f.path).is_file(), "{}", f.path);
    }
    let left: Vec<&str> = missing(&dir).iter().map(|f| f.url).collect();
    let net = Net { got: Mutex::new(vec![]), fail: None };
    download_model(&net, &dir, &|_, _| true).unwrap();
    let mut got = net.got.lock().unwrap().clone();
    got.sort();
    let mut left = left;
    left.sort();
    assert_eq!(got, left);
    assert!(missing(&dir).is_empty());
    assert!(!dir.join("sherpa-onnx-pyannote-segmentation-3-0.tar.bz2.part").exists());
}

/// Jakub, 20 Dec 18:38: "Keep in mind I want all the models in our repo so it's self contained".
#[test]
fn every_model_file_comes_from_this_repos_release_and_nowhere_else() {
    let dir = temp("download-ours");
    let net = Net { got: Mutex::new(vec![]), fail: None };
    download_model(&net, &dir, &|_, _| true).unwrap();
    let got = net.got.lock().unwrap().clone();
    assert_eq!(got.len(), 5);
    assert!(got.iter().all(|u| u.starts_with("https://github.com/TheZlodziej/letsdubit/releases/download/models/")));
    assert!(got.contains(&"https://github.com/TheZlodziej/letsdubit/releases/download/models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2".to_string()));
    // A file the release doesn't have is an error, not a download from somewhere else.
    let dir = temp("download-ours-missing");
    let net = Net { got: Mutex::new(vec![]), fail: Some("UVR-MDX-NET") };
    assert!(download_model(&net, &dir, &|_, _| true).is_err());
    assert!(net.got.lock().unwrap().iter().all(|u| u.starts_with("https://github.com/TheZlodziej/letsdubit/releases/download/models/")));
    // Each file keeps the name it has where others publish it, so the workflow's copy is found.
    for f in MODEL.iter().chain(&letsdubit_core::speech::SPLIT).filter(|f| !f.source.is_empty()) {
        assert_eq!(f.url.rsplit('/').next(), f.source.rsplit('/').next());
    }
}

/// Jakub, 16 Dec: "Add an option to skip automatic generation (Automatic subs enabled by default)".
#[test]
fn skipping_finds_nothing_needs_no_model_and_the_project_is_ready() {
    let dir = temp("skip");
    let models = dir.join("models");
    let (ffmpeg, whisper, voices) = (Ffmpeg::default(), Whisper(RefCell::new(None)), Voices(RefCell::new(false)));
    let disk = Disk::new(&dir);
    assert!(!Hints::default().skip, "finding lines is on unless turned off");
    let hints = Hints { skip: true, ..Hints::default() };
    let p = find_and_save(&disk, &ffmpeg, &whisper, &voices, &Now, &mut Counting(0), &models, project(ProjectState::Ready), &hints, Then::Done, &mut |_, _| panic!("nothing is found")).unwrap();
    assert_eq!(p.state, ProjectState::Ready);
    assert_eq!((*ffmpeg.0.borrow(), whisper.0.borrow().clone(), *voices.0.borrow()), (0, None, false));
    assert!(disk.states.borrow().is_empty());
}

/// DUB-102, Jakub, 23 Dec: "regenerate automatic lines and voices too". The new lines are saved only when all of them
/// are found, so a stop, a failure or missing models leave the project as it was.
#[test]
fn lines_found_again_replace_the_old_ones_and_a_stop_keeps_them() {
    let dir = temp("again");
    let models = dir.join("models");
    let (ffmpeg, whisper, voices) = (Ffmpeg::default(), Whisper(RefCell::new(None)), Voices(RefCell::new(false)));
    let disk = Disk::new(&dir);
    let p = || Project { muted: vec![letsdubit_core::id::Id::new(&mut Counting(9))], ..project(ProjectState::Ready) };
    let again = |p: Project, go_on: &dyn Fn(Step) -> bool| find_again(&disk, &ffmpeg, &whisper, &voices, &Now, &mut Counting(0), &models, p, &Hints { language: Some("pl".into()), ..Hints::default() }, &mut |st, _| go_on(st));
    assert!(matches!(again(p(), &|_| true), Err(DetectError::NoModel)));
    with_model(&models);
    assert!(matches!(again(project(ProjectState::Unfinished), &|_| true), Err(DetectError::NotReady)));
    assert!(matches!(again(p(), &|st| st != Step::Group), Err(DetectError::Stopped)));
    assert!(disk.script.borrow().is_none() && disk.states.borrow().is_empty(), "nothing was saved");

    let done = again(p(), &|_| true).unwrap();
    assert_eq!((done.state, done.edited_ms, done.muted.len()), (ProjectState::Ready, 5, 0));
    assert_eq!(disk.script.borrow().as_ref().unwrap().lines.len(), 2);
    // DUB-135: with the language that was chosen, which is there the next time.
    assert_eq!(whisper.0.borrow().as_deref(), Some("pl"));
    assert_eq!(done.find.unwrap().language.as_deref(), Some("pl"));
    // Never saved as Finding: the app closed halfway leaves it ready, with its old lines.
    assert_eq!(*disk.states.borrow(), [ProjectState::Ready]);

    // DUB-142: the Advanced settings count, and are there the next time.
    let changes = Changes { pause_ms: Some(50), ..Changes::default() };
    let done = find_again(&disk, &ffmpeg, &whisper, &voices, &Now, &mut Counting(0), &models, p(), &Hints { changes: changes.clone(), ..Hints::default() }, &mut |_, _| true).unwrap();
    assert_eq!(done.find.unwrap().changes, changes);
    assert_eq!(disk.script.borrow().as_ref().unwrap().lines.len(), 3, "the laugh 0.1 s after No! is on its own");
}

/// Jakub, 25 Dec: 120 letters is the default, and No limit stays a choice: it's kept as 0.
#[test]
fn no_limit_is_not_the_same_as_an_untouched_line_length() {
    let most = |line_letters| Changes { line_letters, ..Changes::default() }.rules().line_letters;
    assert_eq!((most(None), most(Some(0)), most(Some(80))), (Some(120), None, Some(80)));
}
