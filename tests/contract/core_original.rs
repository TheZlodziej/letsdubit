//! DUB-56: the original sound split into voices and background, and overlapping voices told apart, with fake tools.

#[path = "support/ids.rs"]
mod ids;
use ids::named;
use letsdubit_core::id::Id;
use letsdubit_core::detect::Turn;
use letsdubit_core::original::{clip_sounds, guessed, hear, heard, with_missed_ends, is_heard, load, forget_voices, voices_made, loudness, to_text, SOUND16_FILE, SPEECH_FILE, bed, ducked_background, make_takes, without, prepare, reclaim, split, Stage, takes, takes_made, voice_wave, Speech, BACKGROUND_FILE, VOICES16_FILE, VOICES_FILE};
use letsdubit_core::ports::{Media, Progress, ProjectStore, Separator, Speakers, TwoVoices};
use letsdubit_core::project::Project;
use letsdubit_core::script::{Character, Line, Script};
use letsdubit_core::wav::{encode_mono16, encode_pcm16, pcm16, read_mono16};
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
    fn copy_in(&self, _: &str, _: &Path, _: &mut dyn FnMut() -> bool) -> io::Result<PathBuf> { unreachable!() }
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
    fn make_proxy(&self, _: &Path, _: &Path, _: &[(u64, u64)], _: &mut dyn FnMut(u8) -> bool) -> io::Result<()> { Ok(()) }
    fn picture(&self, _: &Path, _: u64, _: &Path) -> io::Result<()> { Ok(()) }
    fn waveform(&self, _: &Path, _: u32, _: &Path) -> io::Result<()> { Ok(()) }
    /// The video's sound: silent, but for a second at 0.4 from 8 s.
    fn speech(&self, video: &Path, out: &Path) -> io::Result<()> {
        assert!(video.ends_with("proxy.mp4"));
        self.0.borrow_mut().push("speech".into());
        let sound: Vec<f32> = (0..16_000 * 10).map(|i| if (16_000 * 8..16_000 * 9).contains(&i) { 0.4 } else { 0.0 }).collect();
        std::fs::write(out, encode_mono16(&sound, 16_000))
    }
    fn sound(&self, from: &Path, out: &Path) -> io::Result<()> {
        if from.ends_with("proxy.mp4") {
            self.0.borrow_mut().push("sound".into());
            return std::fs::write(out, b"whole");
        }
        // A split voice (16 kHz mono) at the sound's rate (8 kHz here), in stereo.
        let (samples, rate) = read_mono16(from)?;
        assert_eq!(rate, 16_000);
        let half: Vec<f32> = samples.iter().step_by(2).copied().collect();
        std::fs::write(out, encode_pcm16(&[&half, &half], 8_000))
    }
    fn speech_of(&self, sound: &Path, out: &Path) -> io::Result<()> {
        let bytes = std::fs::read(sound)?;
        if bytes != b"v" {
            // Made again from voices that changed (DUB-57): their first channel at 16 kHz.
            assert!(sound.ends_with(VOICES_FILE), "made from the voices");
            self.0.borrow_mut().push("16k again".into());
            let (ch, _) = pcm16(&bytes)?;
            let twice: Vec<f32> = ch[0].iter().flat_map(|&x| [x, x]).collect();
            return std::fs::write(out, encode_mono16(&twice, 16_000));
        }
        self.0.borrow_mut().push("16k".into());
        std::fs::write(out, b"16k")
    }
}

/// Splits into two steady tones: A at 0.5, B at 0.25 (or silence when `b_quiet`).
#[derive(Default)]
struct Models {
    b_quiet: bool,
    voices: RefCell<u32>,
    /// How many times overlaps were handed over.
    calls: RefCell<u32>,
    /// How many samples each two-speaker split was given.
    spans: RefCell<Vec<usize>>,
}
impl Separator for Models {
    fn voices(&self, sound: &Path, voices: &Path, background: &Path, progress: Progress) -> io::Result<()> {
        assert_eq!(std::fs::read(sound)?, b"whole");
        *self.voices.borrow_mut() += 1;
        if !progress(50) {
            return Err(io::ErrorKind::Interrupted.into());
        }
        std::fs::write(voices, b"v")?;
        std::fs::write(background, b"b")
    }
    fn speakers(&self, overlaps: &[TwoVoices], progress: Progress) -> io::Result<()> {
        *self.calls.borrow_mut() += 1;
        for (n, two) in overlaps.iter().enumerate() {
            let (samples, rate) = read_mono16(&two.both)?;
            assert_eq!(rate, 16_000);
            self.spans.borrow_mut().push(samples.len());
            std::fs::write(&two.a, encode_mono16(&vec![0.5; samples.len()], rate))?;
            std::fs::write(&two.b, encode_mono16(&vec![if self.b_quiet { 0.0 } else { 0.25 }; samples.len()], rate))?;
            progress(((n + 1) * 100 / overlaps.len()) as u8);
        }
        Ok(())
    }
}

/// v alone (asked from 1 s) and b alone (asked from 3 s) each have a print; split voice A (0.5) is like [1, 0],
/// B (0.25) like [0, 1].
struct Prints {
    v: Vec<f32>,
    b: Vec<f32>,
}
impl Speakers for Prints {
    fn turns(&self, _: &Path, _: Progress) -> io::Result<Vec<Turn>> { unreachable!() }
    fn print(&self, wav: &Path, spans: &[(u64, u64)]) -> io::Result<Vec<f32>> {
        if wav.ends_with(VOICES16_FILE) {
            // Each from where only they speak.
            return Ok(match spans {
                [(1_000, 2_500)] => self.v.clone(),
                [(3_000, 5_000), (_, _)] => self.b.clone(),
                other => panic!("a print of {other:?}"),
            });
        }
        let (samples, _) = read_mono16(wav)?;
        Ok(if samples[0] > 0.4 { vec![1.0, 0.0] } else { vec![0.0, 1.0] })
    }
}
/// v sounds like split voice B, b like A.
fn told_apart() -> Prints {
    Prints { v: vec![0.0, 1.0], b: vec![1.0, 0.0] }
}

/// v speaks 1 to 3 s, b 2.5 to 5 s and 8 to 9 s: both at once from 2.5 to 3 s.
fn script() -> Script {
    let c = |id: &str| Character { id: named(id), name: id.into(), colour: "#A98BFF".into() };
    let l = |id: &str, ch: &str, s: u64, e: u64| Line { id: named(id), character: Some(named(ch)), start_ms: s, end_ms: e, text: "x".into() };
    Script { characters: vec![c("v"), c("b")], lines: vec![l("1", "v", 0, 4_000), l("2", "b", 1_500, 6_000), l("3", "b", 7_000, 10_000)] }
}
fn speech() -> Speech {
    vec![(named("1"), 1_000, 3_000), (named("2"), 2_500, 5_000), (named("3"), 8_000, 9_000)]
}
/// A project whose sound is split already: 10 s of voices at 0.1 (8 kHz stereo, and 16 kHz mono).
fn split_project(name: &str) -> (PathBuf, Disk) {
    let dir = temp(name);
    let flat = vec![0.1; 8_000 * 10];
    std::fs::write(dir.join(VOICES_FILE), encode_pcm16(&[&flat, &flat], 8_000)).unwrap();
    std::fs::write(dir.join(VOICES16_FILE), encode_mono16(&vec![0.1; 16_000 * 10], 16_000)).unwrap();
    std::fs::write(dir.join(BACKGROUND_FILE), encode_pcm16(&[&vec![0.0; 8_000 * 10], &vec![0.0; 8_000 * 10]], 8_000)).unwrap();
    (dir.clone(), Disk(dir))
}
/// The level of a WAV's first channel at `ms`, at 8 kHz.
fn level(file: &Path, ms: usize) -> f32 {
    pcm16(&std::fs::read(file).unwrap()).unwrap().0[0][ms * 8]
}
fn near(got: f32, want: f32) -> bool {
    (got - want).abs() < 0.002
}

#[test]
fn the_sound_is_split_into_voices_and_background_once() {
    let dir = temp("split");
    let (disk, ffmpeg, models) = (Disk(dir.clone()), Ffmpeg::default(), Models::default());
    let mut seen = Vec::new();
    split(&disk, &ffmpeg, &models, "p", &mut |n| { seen.push(n); true }).unwrap();
    for f in [VOICES_FILE, BACKGROUND_FILE, VOICES16_FILE] {
        assert!(dir.join(f).exists(), "{f}");
    }
    assert!(seen.contains(&50) && seen.last() == Some(&100));
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 3, "the whole sound isn't kept");
    split(&disk, &ffmpeg, &models, "p", &mut |_| true).unwrap();
    assert_eq!((*models.voices.borrow(), ffmpeg.0.borrow().clone()), (1, vec!["sound".to_string(), "16k".to_string()]));
}

/// DUB-124: the voices and the background of a video without sound are silence too, without a model.
#[test]
fn silence_is_split_into_silent_voices_and_background() {
    struct Silence;
    impl Media for Silence {
        fn available(&self) -> bool { true }
        fn length_ms(&self, _: &Path) -> Option<u64> { None }
        fn make_proxy(&self, _: &Path, _: &Path, _: &[(u64, u64)], _: &mut dyn FnMut(u8) -> bool) -> io::Result<()> { Ok(()) }
        fn picture(&self, _: &Path, _: u64, _: &Path) -> io::Result<()> { Ok(()) }
        fn waveform(&self, _: &Path, _: u32, _: &Path) -> io::Result<()> { Ok(()) }
        fn speech(&self, _: &Path, _: &Path) -> io::Result<()> { unreachable!() }
        fn sound(&self, _: &Path, out: &Path) -> io::Result<()> { std::fs::write(out, encode_pcm16(&[&[0.0; 800], &[0.0; 800]], 8_000)) }
        fn speech_of(&self, _: &Path, out: &Path) -> io::Result<()> { std::fs::write(out, encode_mono16(&[0.0; 1600], 16_000)) }
    }
    let dir = temp("split-silence");
    let models = Models::default();
    split(&Disk(dir.clone()), &Silence, &models, "p", &mut |_| true).unwrap();
    assert_eq!(*models.voices.borrow(), 0);
    for f in [VOICES_FILE, BACKGROUND_FILE] {
        assert!(letsdubit_core::wav::is_silent(&dir.join(f)), "{f}");
    }
    assert!(!letsdubit_core::wav::is_silent(&dir.join("not-there.wav")));
}

/// Jakub, 20 Dec 16:15: "i'd rather all the voices are stored separately and It would be better if it was stored in
/// the project".
#[test]
fn every_line_gets_its_own_voice_as_a_take_kept_in_the_project() {
    let (dir, disk) = split_project("takes");
    let (s, sp, models) = (script(), speech(), Models::default());
    assert!(!takes_made(&disk, "p", &s, &sp));
    make_takes(&disk, &Ffmpeg::default(), &models, &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    assert!(takes_made(&disk, "p", &s, &sp));
    let all = takes(&disk, "p");
    assert_eq!(all.iter().map(|t| (t.line, t.from_ms, t.to_ms, t.character)).collect::<Vec<_>>(), [("1", 1_000, 3_000, "v"), ("2", 2_500, 5_000, "b"), ("3", 8_000, 9_000, "b")].map(|(l, a, b, c)| (named(l), a, b, Some(named(c)))));
    assert!(all.iter().all(|t| t.file.starts_with(dir.join("original")) && t.file.is_file()));
    let (first, rate) = pcm16(&std::fs::read(&all[0].file).unwrap()).unwrap();
    assert_eq!((first.len(), first[0].len(), rate), (2, 16_000, 8_000), "as the voices are: stereo, 2 s long");
    // Where only one speaks the take is the voices as they are; where both do, each has only their own voice.
    assert!(near(level(&all[0].file, 500), 0.1) && near(level(&all[0].file, 1_750), 0.25), "v: voice B in the overlap");
    assert!(near(level(&all[1].file, 250), 0.5) && near(level(&all[1].file, 1_500), 0.1), "b: voice A in the overlap");
    assert!(near(level(&all[2].file, 500), 0.1));
    assert_eq!(*models.spans.borrow(), vec![16 * 2_500], "the half second both speak, and a second each side, is split");
}

/// DUB-128, Jakub, 25 Dec: "The original waveform should be only of the character so you know when to start".
#[test]
fn a_clips_voice_is_only_the_lines_character() {
    let (_dir, disk) = split_project("voice-wave");
    let (s, sp) = (script(), speech());
    let wave = |line: &str, ch: &str, from, to| voice_wave(&disk, "p", &named(line), &named(ch), from, to);
    assert!(wave("1", "v", 0, 4_000).is_empty(), "no separate voices yet");
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    let v = wave("1", "v", 0, 5_000);
    let speaks = |w: &[u8], from: usize, to: usize| w[from / 20..to / 20].iter().all(|x| *x > 0);
    let quiet = |w: &[u8], from: usize, to: usize| w[from / 20..to / 20].iter().all(|x| *x == 0);
    assert_eq!(v.len(), 250, "50 a second");
    assert!(quiet(&v, 0, 1_000) && speaks(&v, 1_000, 3_000) && quiet(&v, 3_000, 5_000), "b speaks up to 5 s");
    // Every line of the character in the clip, also one that began before it.
    let b = wave("3", "b", 4_500, 9_500);
    assert!(speaks(&b, 0, 500) && quiet(&b, 500, 3_500) && speaks(&b, 3_500, 4_500) && quiet(&b, 4_500, 5_000));
    assert!(wave("1", "b", 0, 5_000).is_empty(), "made for someone else");
}

/// DUB-64, Jakub, 21 Dec: "make the recording loudness match the original audio loudness". A line's original voice
/// is as loud as its own take once the voices are split, and as the video's sound where it's spoken before that.
#[test]
fn a_lines_original_voice_is_as_loud_as_its_own_take_or_else_the_sound_where_its_spoken() {
    let (dir, disk) = split_project("loudness");
    let media = Ffmpeg::default();
    let (s, sp) = (script(), speech());
    // The sound the lines were found in: quiet, but line 3's speech (8 to 9 s) is loud.
    let sound: Vec<f32> = (0..16_000 * 10).map(|i| if (16_000 * 8..16_000 * 9).contains(&i) { 0.4 } else { 0.05 }).collect();
    std::fs::write(dir.join(SOUND16_FILE), encode_mono16(&sound, 16_000)).unwrap();
    std::fs::write(dir.join(SPEECH_FILE), to_text(&sp)).unwrap();
    let near_to = |got: Option<f32>, want: f32| got.is_some_and(|g| (g - want).abs() < 0.002);
    assert!(near_to(loudness(&disk, &media, "p", &s, named("3")), 0.4), "{:?}", loudness(&disk, &media, "p", &s, named("3")));
    assert!(near_to(loudness(&disk, &media, "p", &s, named("1")), 0.05));
    assert_eq!(loudness(&disk, &media, "p", &s, named("gone")), None);
    // Split: each line's own voice is 0.1.
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    assert!(near_to(loudness(&disk, &media, "p", &s, named("3")), 0.1), "{:?}", loudness(&disk, &media, "p", &s, named("3")));
}

/// Jakub, 23 Dec: "normalize button does not check in singleplayer". A project without the sound its lines were found
/// in (typed lines, a project file without it) had nothing to match: the sound is made from its video, once.
#[test]
fn a_missing_sound_is_made_from_the_video_to_know_how_loud_a_line_is() {
    let (dir, disk) = split_project("loudness-missing");
    let (media, s) = (Ffmpeg::default(), script());
    std::fs::write(dir.join(SPEECH_FILE), to_text(&speech())).unwrap();
    assert!(!dir.join(SOUND16_FILE).exists());
    let got = loudness(&disk, &media, "p", &s, named("3"));
    assert!(got.is_some_and(|g| (g - 0.4).abs() < 0.002), "{got:?}");
    assert_eq!(loudness(&disk, &media, "p", &s, named("1")), None, "nobody is heard there");
    assert_eq!(*media.0.borrow(), ["speech"], "made once");
}

/// Jakub, 24 Dec: "are you sure [...] we are keeping only the file we are actually using and the old ones are deleted?"
#[test]
fn takes_and_split_voices_of_lines_that_are_gone_are_deleted() {
    let (dir, disk) = split_project("gone");
    let (mut s, mut sp) = (script(), speech());
    let files = || {
        let mut f: Vec<_> = std::fs::read_dir(dir.join("original")).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect();
        f.sort();
        f
    };
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    assert_eq!(files(), ["001.wav", "002.wav", "003.wav", "index.txt", "split-1500-4000-a.wav", "split-1500-4000-b.wav", "unsure.txt"]);
    // Line 3 is removed, and line 2 starts after line 1 now.
    s.lines.pop();
    sp.pop();
    s.lines[1].start_ms = 3_500;
    sp[1].1 = 3_500;
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    assert_eq!(files(), ["001.wav", "002.wav", "index.txt", "unsure.txt"]);
    assert!(takes_made(&disk, "p", &s, &sp));
}

#[test]
fn takes_are_made_again_when_a_line_changes_without_splitting_the_same_overlap_twice() {
    let (_dir, disk) = split_project("again");
    let (mut s, sp, models) = (script(), speech(), Models::default());
    make_takes(&disk, &Ffmpeg::default(), &models, &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    s.lines[2].character = Some(named("v"));
    assert!(!takes_made(&disk, "p", &s, &sp), "another character says line 3 now");
    s.lines[2].character = Some(named("b"));
    s.lines[2].end_ms = 8_500;
    assert!(!takes_made(&disk, "p", &s, &sp), "line 3 ends sooner");
    make_takes(&disk, &Ffmpeg::default(), &models, &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    assert!(takes_made(&disk, "p", &s, &sp));
    assert_eq!(takes(&disk, "p")[2].to_ms, 8_500);
    assert_eq!(models.spans.borrow().len(), 1, "the overlap was split once");
}

/// DUB-111: overlaps are handed over together, so that several can be split at once; one already split isn't.
#[test]
fn every_new_overlap_is_split_in_one_go() {
    let (_dir, disk) = split_project("in-one-go");
    let (mut s, sp, models) = (script(), speech(), Models::default());
    make_takes(&disk, &Ffmpeg::default(), &models, &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    assert_eq!((*models.calls.borrow(), models.spans.borrow().len()), (1, 1));
    // v speaks over line 3 too, in two places.
    for (n, (a, b)) in [(8_100, 8_400), (8_600, 8_900)].into_iter().enumerate() {
        s.lines.push(Line { id: named(&format!("new{n}")), character: Some(named("v")), start_ms: a, end_ms: b, text: String::new() });
    }
    let mut seen = Vec::new();
    make_takes(&disk, &Ffmpeg::default(), &models, &Anyone, "p", &s, &sp, &mut |n| { seen.push(n); true }).unwrap();
    assert_eq!((*models.calls.borrow(), models.spans.borrow().len()), (2, 3));
    assert!(seen.is_sorted() && seen.last() == Some(&100), "{seen:?}");
}

struct Anyone;
impl Speakers for Anyone {
    fn turns(&self, _: &Path, _: Progress) -> io::Result<Vec<Turn>> { unreachable!() }
    fn print(&self, _: &Path, _: &[(u64, u64)]) -> io::Result<Vec<f32>> { Ok(vec![1.0, 0.0]) }
}

/// Jakub, 20 Dec 15:37: "when you keep original voice on a character that overlaps another one that you are dubbing
/// ... the original voice gets cut off".
#[test]
fn the_dubbed_video_has_the_takes_that_stay_and_none_of_the_dubbed_characters_voice() {
    let (dir, disk) = split_project("bed");
    let (s, sp) = (script(), speech());
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    let out = dir.join("bed.wav");
    // v is dubbed: lines 2 and 3 (b) stay.
    bed(&disk, "p", &s, &|line| *line != named("1"), &out).unwrap();
    let (channels, rate) = pcm16(&std::fs::read(&out).unwrap()).unwrap();
    assert_eq!((channels.len(), channels[0].len(), rate), (2, 80_000, 8_000));
    assert!(near(level(&out, 1_750), 0.0), "v alone: gone");
    assert!(near(level(&out, 2_750), 0.5), "both at once: only b (voice A) is left");
    assert!(near(level(&out, 4_000), 0.1) && near(level(&out, 8_500), 0.1), "b alone: as it was");
    assert!(near(level(&out, 6_500), 0.1), "said in no line: as it was");
}

/// Jakub, 20 Dec 23:09: "You can still hear the original voice line even if i recorded empty line". The dubbed line's
/// voice went only over its found speech; what the character said before and after it stayed.
#[test]
fn nothing_of_a_dubbed_line_is_heard_even_outside_its_found_speech() {
    let (dir, disk) = split_project("bed-whole");
    let (s, sp) = (script(), speech());
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    let out = dir.join("bed.wav");
    // Line 1 is 0 to 4 s, its speech 1 to 3 s; line 3 is 7 to 10 s, its speech 8 to 9 s.
    bed(&disk, "p", &s, &|line| *line == named("2"), &out).unwrap();
    assert!(near(level(&out, 500), 0.0), "before line 1's speech, in the line");
    assert!(near(level(&out, 7_500), 0.0) && near(level(&out, 9_500), 0.0), "around line 3's speech, in the line");
    assert!(near(level(&out, 4_500), 0.1), "line 2 stays");
    assert!(near(level(&out, 6_500), 0.1), "said in no line: as it was");
}

/// Jakub, 20 Dec 23:11: "I'd like to not hear the original voice lines at all when I'm recording them".
#[test]
fn recording_a_character_plays_the_music_and_the_others_without_their_voice() {
    let (dir, disk) = split_project("without");
    std::fs::write(dir.join(BACKGROUND_FILE), encode_pcm16(&[&vec![0.04; 80_000], &vec![0.04; 80_000]], 8_000)).unwrap();
    let (s, sp) = (script(), speech());
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    let out = dir.join("without.wav");
    without(&disk, "p", &s, &named("v"), &out).unwrap();
    assert!(near(level(&out, 500), 0.04) && near(level(&out, 1_750), 0.04), "v's line: only the music");
    assert!(near(level(&out, 2_750), 0.54), "both at once: the music and b (voice A)");
    assert!(near(level(&out, 8_500), 0.14) && near(level(&out, 6_500), 0.14), "b and what is said in no line stay");
    assert!(!dir.join("without.voices.wav").exists(), "nothing left behind");
}

/// DUB-202: a player's clip has the same sounds as the host's Record, for its few seconds only.
#[test]
fn a_clips_sounds_are_its_stretch_of_the_scene_and_the_lines_own_voice() {
    let (dir, disk) = split_project("clip-sounds");
    std::fs::write(dir.join(BACKGROUND_FILE), encode_pcm16(&[&vec![0.04; 80_000], &vec![0.04; 80_000]], 8_000)).unwrap();
    let (s, sp) = (script(), speech());
    std::fs::write(dir.join(SPEECH_FILE), to_text(&sp)).unwrap();
    let (whole, out, voice) = (dir.join("whole.wav"), dir.join("out.wav"), dir.join("voice.wav"));
    assert!(!clip_sounds(&disk, "p", &s, &named("1"), (500, 4_000), &out, &voice).unwrap(), "no voices yet");
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    without(&disk, "p", &s, &named("v"), &whole).unwrap();
    assert!(clip_sounds(&disk, "p", &s, &named("1"), (500, 4_000), &out, &voice).unwrap());
    let read = |f: &std::path::Path| pcm16(&std::fs::read(f).unwrap()).unwrap().0;
    assert_eq!(read(&out)[0], read(&whole)[0][4_000..32_000], "the same stretch of the whole one");
    let take = takes(&disk, "p").into_iter().find(|t| t.line == named("1")).unwrap();
    let (said, own) = (read(&voice), read(&take.file));
    let start = (take.from_ms as usize - 500) * 8;
    assert_eq!(said[0].len(), 28_000);
    assert_eq!(said[0][start..start + own[0].len()], own[0][..], "the voice where it's said");
    assert!(said[0][..start].iter().chain(&said[0][start + own[0].len()..]).all(|x| *x == 0.0), "and nothing else");
}

/// Jakub, 21 Dec 00:24 and 00:49: the faint voice the split leaves in the music. The voice range of the background
/// goes down under each dubbed line; elsewhere it's as it was.
#[test]
fn the_voice_range_of_the_background_goes_down_under_a_dubbed_line() {
    let (dir, disk) = split_project("duck");
    let hum: Vec<f32> = (0..80_000).map(|i| 0.1 * (2.0 * std::f32::consts::PI * 1_000.0 * i as f32 / 8_000.0).sin()).collect();
    std::fs::write(dir.join(BACKGROUND_FILE), encode_pcm16(&[&hum, &hum], 8_000)).unwrap();
    let out = dir.join("ducked.wav");
    // Line 3 (7 to 10 s) is dubbed.
    ducked_background(&disk, "p", &script(), &|line| *line != named("3"), &out).unwrap();
    let (ch, _) = pcm16(&std::fs::read(&out).unwrap()).unwrap();
    let rms = |a: usize, b: usize| (ch[0][a * 8..b * 8].iter().map(|x| x * x).sum::<f32>() / ((b - a) * 8) as f32).sqrt();
    assert!(rms(8_000, 9_500) < 0.1 / 2f32.sqrt() / 20.0, "under line 3: down more than 26 dB, {}", rms(8_000, 9_500));
    assert!((rms(4_000, 6_000) - 0.1 / 2f32.sqrt()).abs() < 0.002, "elsewhere as it was");
}

#[test]
fn takes_that_all_stay_sound_as_the_original_did() {
    let (dir, disk) = split_project("bed-all");
    let (s, sp) = (script(), speech());
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    let out = dir.join("bed.wav");
    bed(&disk, "p", &s, &|_| true, &out).unwrap();
    let all = pcm16(&std::fs::read(&out).unwrap()).unwrap().0;
    // Nothing is heard where a take starts or ends (1 s, 5 s, 8 s, 9 s): no dip, no click.
    for at in [7_990..8_010, 39_990..40_010, 63_990..64_010, 71_990..72_010] {
        assert!(all[0][at.clone()].iter().all(|x| near(*x, 0.1)), "{:?}", &all[0][at]);
    }
    assert!(near(all[1][8_000 * 3 / 2], 0.1));
    assert!(near(all[0][2_750 * 8], 0.75), "both at once: the two split voices together");
    bed(&disk, "p", &s, &|_| false, &out).unwrap();
    assert!(near(level(&out, 1_750), 0.0) && near(level(&out, 8_500), 0.0) && near(level(&out, 6_500), 0.1), "none stay: only what is said in no line");
}

#[test]
fn voices_that_cannot_be_told_apart_are_shared_by_the_two_lines() {
    let (dir, disk) = split_project("unsure");
    let (s, sp) = (script(), speech());
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &Prints { v: vec![0.7, 0.7], b: vec![0.7, 0.7] }, "p", &s, &sp, &mut |_| true).unwrap();
    let all = takes(&disk, "p");
    assert!(near(level(&all[0].file, 1_750), 0.05) && near(level(&all[1].file, 250), 0.05), "half each");
    let out = dir.join("bed.wav");
    bed(&disk, "p", &s, &|_| true, &out).unwrap();
    assert!(near(level(&out, 2_750), 0.1), "together they're what was there");
    bed(&disk, "p", &s, &|line| *line != named("1"), &out).unwrap();
    // Jakub, 21 Dec 00:19: "You can clearly hear the original still": the half that stayed had the dubbed voice in it.
    assert!(near(level(&out, 2_750), 0.0), "one dubbed: the other's take is left out where it has the dubbed voice too");
    assert!(near(level(&out, 4_000), 0.1), "and is as it was after");
}

/// Jakub, 21 Dec 01:15: "The quality of that is very bad". In Record the man answering over the line went with the
/// character's voice wherever the two weren't told apart; there he stays, with the trace of the character under him.
#[test]
fn recording_a_character_keeps_the_others_where_they_were_not_told_apart() {
    let (dir, disk) = split_project("without-unsure");
    std::fs::write(dir.join(BACKGROUND_FILE), encode_pcm16(&[&vec![0.0; 80_000], &vec![0.0; 80_000]], 8_000)).unwrap();
    let (s, sp) = (script(), speech());
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &Prints { v: vec![0.7, 0.7], b: vec![0.7, 0.7] }, "p", &s, &sp, &mut |_| true).unwrap();
    let out = dir.join("without.wav");
    without(&disk, "p", &s, &named("v"), &out).unwrap();
    assert!(near(level(&out, 2_750), 0.05), "b's half of the overlap is there");
    assert!(near(level(&out, 1_750), 0.0), "v alone: gone");
}

/// In Record the music under your line goes down less than in the export, so it isn't a silent hole (Jakub, 21 Dec 01:15).
#[test]
fn recording_a_character_turns_the_music_under_their_line_down_a_little() {
    let (dir, disk) = split_project("without-duck");
    let hum: Vec<f32> = (0..80_000).map(|i| 0.1 * (2.0 * std::f32::consts::PI * 1_000.0 * i as f32 / 8_000.0).sin()).collect();
    std::fs::write(dir.join(BACKGROUND_FILE), encode_pcm16(&[&hum, &hum], 8_000)).unwrap();
    let (s, sp) = (script(), speech());
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    let out = dir.join("without.wav");
    // b's line 3 (7 to 10 s), where only the music is.
    without(&disk, "p", &s, &named("b"), &out).unwrap();
    let (ch, _) = pcm16(&std::fs::read(&out).unwrap()).unwrap();
    let rms = |a: usize, b: usize| (ch[0][a * 8..b * 8].iter().map(|x| x * x).sum::<f32>() / ((b - a) * 8) as f32).sqrt();
    let db = 20.0 * (rms(8_000, 9_500) / (0.1 / 2f32.sqrt())).log10();
    // The test sound is at 8 kHz, so the band reaches past its top and the duck lands a few dB off 12.
    assert!((-20.0..-8.0).contains(&db), "about 12 dB down, not 30: {db}");
}

/// Jakub's Breaking Bad export, 21 Dec: a short line that stays, said inside a long dubbed one and not told apart from
/// it, vanished from the dub. It stays as it is when the overlap is most of it.
#[test]
fn a_line_that_stays_inside_a_dubbed_one_is_not_left_out_whole() {
    let (dir, disk) = split_project("unsure-inside");
    let c = |id: &str| Character { id: named(id), name: id.into(), colour: "#A98BFF".into() };
    let l = |id: &str, ch: &str, s: u64, e: u64| Line { id: named(id), character: Some(named(ch)), start_ms: s, end_ms: e, text: "x".into() };
    let s = Script { characters: vec![c("v"), c("b")], lines: vec![l("1", "v", 0, 9_000), l("2", "b", 4_000, 6_000)] };
    let sp: Speech = vec![(named("1"), 0, 9_000), (named("2"), 4_000, 6_000)];
    // Neither voice is like either character: the two lines aren't told apart.
    struct Alike;
    impl Speakers for Alike {
        fn turns(&self, _: &Path, _: Progress) -> io::Result<Vec<Turn>> { unreachable!() }
        fn print(&self, _: &Path, _: &[(u64, u64)]) -> io::Result<Vec<f32>> { Ok(vec![0.7, 0.7]) }
    }
    make_takes(&disk, &Ffmpeg::default(), &Models::default(), &Alike, "p", &s, &sp, &mut |_| true).unwrap();
    assert!(std::fs::read_to_string(dir.join("original").join("unsure.txt")).unwrap().contains(&format!("{}\t{}\t4000\t6000", named("1"), named("2"))));
    let out = dir.join("bed.wav");
    bed(&disk, "p", &s, &|line| *line != named("1"), &out).unwrap();
    assert!(near(level(&out, 5_000), 0.05), "line 2 is still there");
    assert!(near(level(&out, 2_000), 0.0), "line 1 is gone");
}

#[test]
fn where_only_the_other_character_is_heard_a_line_gets_nothing() {
    let (_dir, disk) = split_project("neither");
    let (s, sp) = (script(), speech());
    // Voice B is silent, and A is b's: v isn't heard in the overlap at all.
    let models = Models { b_quiet: true, ..Models::default() };
    make_takes(&disk, &Ffmpeg::default(), &models, &told_apart(), "p", &s, &sp, &mut |_| true).unwrap();
    let all = takes(&disk, "p");
    assert!(near(level(&all[0].file, 1_750), 0.0), "v: nothing");
    assert!(near(level(&all[1].file, 250), 0.5), "b: the voice heard");
}

/// Jakub, 21 Dec 15:35, Riverdale: "you can hear the other guy's voice too". Two lines overlapped while the two took
/// turns: one voice was heard, both characters sounded like it, and each line got half of it. It goes whole to the one
/// it sounds more like.
#[test]
fn one_voice_heard_where_two_lines_overlap_goes_whole_to_who_it_sounds_more_like() {
    let (dir, disk) = split_project("one-voice");
    let (s, sp) = (script(), speech());
    let models = Models { b_quiet: true, ..Models::default() };
    // Voice A ([1, 0]) is like both, more like v (0.8) than b (0.6).
    make_takes(&disk, &Ffmpeg::default(), &models, &Prints { v: vec![0.8, 0.6], b: vec![0.6, 0.8] }, "p", &s, &sp, &mut |_| true).unwrap();
    let all = takes(&disk, "p");
    assert!(near(level(&all[0].file, 1_750), 0.1), "v: the voice whole, {}", level(&all[0].file, 1_750));
    assert!(near(level(&all[1].file, 250), 0.0), "b: nothing, {}", level(&all[1].file, 250));
    assert_eq!(std::fs::read_to_string(dir.join("original").join("unsure.txt")).unwrap(), "", "decided, not unsure");
}

/// Finding 84: Stop did nothing while the voices were split and saved, which is a quarter of the work.
#[test]
fn a_stop_ends_making_the_voices_and_they_are_made_the_next_time() {
    let dir = temp("stop-split");
    std::fs::write(dir.join("proxy.mp4"), b"video").unwrap();
    let e = prepare(&Disk(dir.clone()), &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &script(), &speech(), &mut |_, n| n < 20).unwrap_err();
    assert_eq!(e.kind(), io::ErrorKind::Interrupted);
    assert!(!dir.join(VOICES_FILE).exists());

    let (dir, store) = split_project("stop-takes");
    std::fs::write(dir.join(BACKGROUND_FILE), b"b").unwrap();
    let e = prepare(&store, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &script(), &speech(), &mut |stage, _| stage != Stage::Takes).unwrap_err();
    assert_eq!(e.kind(), io::ErrorKind::Interrupted);
    assert!(!takes_made(&store, "p", &script(), &speech()));
    prepare(&store, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &script(), &speech(), &mut |_, _| true).unwrap();
    assert!(takes_made(&store, "p", &script(), &speech()));
}

// Jakub, 20 Dec 17:36: "Can we not split them on project creation so you can edit/combine them too?"
#[test]
fn preparing_splits_and_makes_the_takes_once_and_again_only_after_an_edit() {
    let dir = temp("prepare");
    std::fs::write(dir.join("proxy.mp4"), b"video").unwrap();
    let (store, models) = (Disk(dir.clone()), Models::default());
    let mut seen = Vec::new();
    // The fake split writes placeholders, so the takes can't be cut from them: the split itself is what's checked.
    let first = prepare(&store, &Ffmpeg::default(), &models, &told_apart(), "p", &script(), &speech(), &mut |stage, _| { seen.push(stage); true });
    assert!(first.is_err(), "the fake voices aren't a WAV");
    assert_eq!(*models.voices.borrow(), 1);
    assert!(seen.contains(&Stage::Split) && !seen.contains(&Stage::Takes));

    let (dir, store) = split_project("prepare-takes");
    std::fs::write(dir.join(BACKGROUND_FILE), b"b").unwrap();
    let models = Models::default();
    let mut seen = Vec::new();
    prepare(&store, &Ffmpeg::default(), &models, &told_apart(), "p", &script(), &speech(), &mut |stage, _| { seen.push(stage); true }).unwrap();
    assert!(seen.contains(&Stage::Takes));
    assert_eq!(*models.voices.borrow(), 0, "split already");
    assert!(takes_made(&store, "p", &script(), &speech()));
    assert_eq!(models.spans.borrow().len(), 1);

    // Nothing changed: nothing is made again.
    let mut seen = Vec::new();
    prepare(&store, &Ffmpeg::default(), &models, &told_apart(), "p", &script(), &speech(), &mut |stage, _| { seen.push(stage); true }).unwrap();
    assert!(!seen.contains(&Stage::Takes));

    // The two characters merged into one (the editor's Merge): their takes are made again, as that character's.
    let mut merged = script();
    merged.characters.truncate(1);
    for l in &mut merged.lines {
        l.character = Some(named("v"));
    }
    assert!(!takes_made(&store, "p", &merged, &speech()));
    prepare(&store, &Ffmpeg::default(), &models, &told_apart(), "p", &merged, &speech(), &mut |_, _| true).unwrap();
    assert!(takes(&store, "p").iter().all(|t| t.character == Some(named("v"))));
    assert_eq!(models.spans.borrow().len(), 1, "one character speaking twice at once isn't split again");
}

/// A tone at `hz`, `amp` high, `secs` long at 8 kHz.
fn sine(hz: f32, amp: f32, secs: usize) -> Vec<f32> {
    (0..8_000 * secs).map(|i| amp * (2.0 * std::f32::consts::PI * hz * i as f32 / 8_000.0).sin()).collect()
}
/// How loud a WAV's first channel is over the 100 ms from `ms`, at 8 kHz.
fn rms_at(file: &Path, ms: usize) -> f32 {
    let ch = &pcm16(&std::fs::read(file).unwrap()).unwrap().0[0][ms * 8..(ms + 100) * 8];
    (ch.iter().map(|x| x * x).sum::<f32>() / ch.len() as f32).sqrt()
}
fn write_split(dir: &Path, voices: &[f32], bg: &[f32]) {
    std::fs::write(dir.join(VOICES_FILE), encode_pcm16(&[voices, voices], 8_000)).unwrap();
    std::fs::write(dir.join(BACKGROUND_FILE), encode_pcm16(&[bg, bg], 8_000)).unwrap();
}

// DUB-57, Jakub 20 Dec 21:13: "some voices are completely muted even though line is detected well". The split
// had put that line's speech in the background.
#[test]
fn speech_the_split_put_in_the_background_goes_back_into_the_voices_over_that_line() {
    let (dir, disk) = split_project("reclaim");
    // A voice at 1 kHz; over line 3's speech (8 to 9 s) the split left it in the background.
    let mut voices = sine(1_000.0, 0.1, 10);
    voices[8_000 * 8..8_000 * 9].iter_mut().for_each(|x| *x *= 0.05);
    let mut bg = sine(1_000.0, 0.02, 10);
    bg[8_000 * 8..8_000 * 9].iter_mut().for_each(|x| *x *= 15.0);
    write_split(&dir, &voices, &bg);
    let media = Ffmpeg::default();
    assert!(reclaim(&disk, &media, "p", &script(), &speech()).unwrap());
    assert_eq!(*media.0.borrow(), vec!["16k again".to_string()]);
    assert!(rms_at(&dir.join(VOICES_FILE), 8_400) > 0.2, "{}", rms_at(&dir.join(VOICES_FILE), 8_400));
    assert!(rms_at(&dir.join(BACKGROUND_FILE), 8_400) < 0.002);
    // Elsewhere nothing moved.
    assert!((rms_at(&dir.join(VOICES_FILE), 1_500) - 0.1 / 2f32.sqrt()).abs() < 0.003);
    // Done once: nothing more to move.
    assert!(!reclaim(&disk, &media, "p", &script(), &speech()).unwrap());
}

/// Jakub, 21 Dec 00:58: "It didnt really mute all of the lines for players". Voc FT split Dan's TV voice in two, the
/// voices only 2.4 dB above the background in speech's range: it all goes back into the voices.
#[test]
fn a_voice_split_half_into_the_background_goes_back_too() {
    let (dir, disk) = split_project("reclaim-half");
    let voices = sine(1_000.0, 0.1, 10);
    let mut bg = sine(1_000.0, 0.01, 10);
    bg[8_000 * 8..8_000 * 9].copy_from_slice(&sine(1_000.0, 0.075, 1));
    write_split(&dir, &voices, &bg);
    assert!(reclaim(&disk, &Ffmpeg::default(), "p", &script(), &speech()).unwrap());
    assert!(rms_at(&dir.join(BACKGROUND_FILE), 8_400) < 0.002, "line 3: 2.5 dB apart, moved");
    assert!((rms_at(&dir.join(BACKGROUND_FILE), 4_000) - 0.01 / 2f32.sqrt()).abs() < 0.002, "line 2: 20 dB apart, stays");
}

/// Jakub, 21 Dec 02:53, One Tree Hill: "it also totally recognized music as part of the voice". Its music was only 4 dB
/// under the voices, but mostly in its low notes: in speech's range it's far under, and it stays in the background.
#[test]
fn music_under_a_line_stays_in_the_background_when_its_loud_in_the_low_notes_only() {
    let (dir, disk) = split_project("reclaim-music");
    let voices = sine(1_000.0, 0.1, 10);
    let bg: Vec<f32> = sine(110.0, 0.063, 10).iter().zip(sine(1_500.0, 0.02, 10)).map(|(a, b)| a + b).collect();
    write_split(&dir, &voices, &bg);
    assert!(!reclaim(&disk, &Ffmpeg::default(), "p", &script(), &speech()).unwrap(), "nothing moved");
    assert!(rms_at(&dir.join(BACKGROUND_FILE), 8_400) > 0.04);
}


/// DUB-102, Jakub, 23 Dec: "mark a video that needs voice regeneration".
#[test]
fn a_projects_voices_are_out_of_date_once_a_line_changes_and_not_when_only_its_words_do() {
    let (dir, store) = split_project("voices-made");
    std::fs::write(dir.join(BACKGROUND_FILE), b"b").unwrap();
    std::fs::write(dir.join(SPEECH_FILE), to_text(&speech())).unwrap();
    assert!(!voices_made(&store, "p", &script()), "no takes yet");
    assert!(voices_made(&store, "p", &Script::default()), "without lines there is nothing to make");
    prepare(&store, &Ffmpeg::default(), &Models::default(), &told_apart(), "p", &script(), &speech(), &mut |_, _| true).unwrap();
    assert!(voices_made(&store, "p", &script()));

    let mut words = script();
    words.lines[0].text = "Something else".into();
    words.characters[0].name = "Someone else".into();
    assert!(voices_made(&store, "p", &words));
    let mut fewer = script();
    fewer.lines.pop();
    assert!(!voices_made(&store, "p", &fewer));
    let mut nobody = script();
    nobody.lines[0].character = None;
    assert!(!voices_made(&store, "p", &nobody));

    forget_voices(&store, "p");
    assert!(!voices_made(&store, "p", &script()));
    assert!(!dir.join(VOICES_FILE).exists() && !dir.join("original").exists());
}

fn turn(speaker: u32, start_ms: u64, end_ms: u64) -> Turn {
    Turn { start_ms, end_ms, speaker }
}
fn spans(speech: &Speech) -> Vec<(u64, u64)> {
    speech.iter().map(|s| (s.1, s.2)).collect()
}

/// DUB-127: "Original voices start 30 to 350 ms late", so the first syllable was missing.
#[test]
fn a_line_is_heard_from_where_its_voice_starts_not_its_first_word() {
    let said = vec![(named("1"), 1_350, 3_000), (named("2"), 4_000, 5_000), (named("3"), 8_000, 9_000)];
    let got = heard(&script(), &said, &[turn(0, 1_000, 3_100), turn(1, 3_900, 5_000)]);
    assert_eq!(spans(&got), [(950, 3_150), (3_850, 5_050), (8_000, 9_000)], "no turn, no change");
}

/// DUB-127: "Where two people talk at once, the dubbed person's original voice is still heard and the other loses up to
/// a second": the words never overlap, the voices do.
#[test]
fn two_who_talk_at_once_are_both_heard_all_the_way() {
    let said = vec![(named("1"), 1_000, 3_000), (named("2"), 3_000, 5_000)];
    let got = heard(&script(), &said, &[turn(0, 1_000, 3_600), turn(1, 2_500, 5_000)]);
    assert_eq!(spans(&got), [(950, 3_650), (2_450, 5_050)]);
}

#[test]
fn a_line_never_goes_into_another_that_is_heard_alone() {
    let said = vec![(named("1"), 1_000, 3_000), (named("2"), 3_100, 5_000)];
    // The first turn runs on over the start of the other's line, which has its own only from 3.8 s.
    let got = heard(&script(), &said, &[turn(0, 1_000, 3_700), turn(1, 3_800, 5_000)]);
    assert_eq!(spans(&got)[0], (950, 3_100));
}

#[test]
fn lines_of_one_character_in_one_turn_meet_half_way() {
    let said = vec![(named("2"), 1_000, 2_000), (named("3"), 3_000, 4_000)];
    assert_eq!(spans(&heard(&script(), &said, &[turn(0, 500, 4_500)])), [(450, 2_500), (2_500, 4_550)]);
}

/// A project from before DUB-127 gets it once, when its voices are made.
#[test]
fn a_projects_saved_spans_are_brought_out_once() {
    struct Turns(RefCell<u32>);
    impl Speakers for Turns {
        fn turns(&self, _: &Path, _: Progress) -> io::Result<Vec<Turn>> {
            *self.0.borrow_mut() += 1;
            Ok(vec![turn(0, 700, 3_000)])
        }
        fn print(&self, _: &Path, _: &[(u64, u64)]) -> io::Result<Vec<f32>> { unreachable!() }
    }
    let dir = temp("hear");
    let (disk, turns) = (Disk(dir.clone()), Turns(RefCell::new(0)));
    hear(&disk, &Ffmpeg::default(), &turns, "p", &Script::default(), &mut |_| true).unwrap();
    assert!(!dir.join(SPEECH_FILE).exists() && *turns.0.borrow() == 0, "no lines, nothing to find");
    std::fs::write(dir.join(SPEECH_FILE), to_text(&vec![(named("1"), 1_000, 3_000)])).unwrap();
    assert!(!is_heard(&disk, "p"));
    for _ in 0..2 {
        hear(&disk, &Ffmpeg::default(), &turns, "p", &script(), &mut |_| true).unwrap();
        assert!(is_heard(&disk, "p"));
        assert_eq!(load(&disk, "p"), vec![(named("1"), 650, 3_050)]);
    }
    assert_eq!(*turns.0.borrow(), 1);

    // A project without saved spans gets them too, from its lines as they are; the sound an old version kept from
    // before a cut is made again.
    std::fs::remove_file(dir.join(SPEECH_FILE)).unwrap();
    std::fs::write(dir.join(SOUND16_FILE), b"before the cut").unwrap();
    hear(&disk, &Ffmpeg::default(), &turns, "p", &script(), &mut |_| true).unwrap();
    assert!(is_heard(&disk, "p"));
    assert_eq!(load(&disk, "p"), vec![(named("1"), 650, 3_050)], "the others have no turn: taken whole, as before");
    assert_ne!(std::fs::read(dir.join(SOUND16_FILE)).unwrap(), b"before the cut");
}

/// DUB-153: this listens to all of an older project's sound, and nothing asked for a Stop meanwhile.
#[test]
fn finding_where_an_older_projects_voices_are_can_be_stopped() {
    struct Asks;
    impl Speakers for Asks {
        fn turns(&self, _: &Path, progress: Progress) -> io::Result<Vec<Turn>> {
            if progress(0) { Ok(vec![]) } else { Err(io::ErrorKind::Interrupted.into()) }
        }
    }
    let disk = Disk(temp("hear-stop"));
    assert_eq!(hear(&disk, &Ffmpeg::default(), &Asks, "p", &script(), &mut |_| false).unwrap_err().kind(), io::ErrorKind::Interrupted);
    assert!(!is_heard(&disk, "p"), "it's done the next time");
}

/// The coordinator's note, 25 Dec: Regenerate, Voices did nothing for a project from before the spans were saved. Its
/// lines are the found ones with a second more on each side.
#[test]
fn where_the_lines_of_an_old_project_are_spoken_is_told_from_the_turns() {
    let turns = [turn(0, 1_000, 3_100), turn(1, 2_500, 5_000), turn(1, 7_900, 9_000)];
    let before = script();
    // The first begins with the video, where less than a second was added.
    assert_eq!(guessed(&before, &turns), vec![(named("1"), 1_000, 3_100), (named("2"), 2_500, 5_000), (named("3"), 7_900, 9_000)]);
    // One the host cut to less than its room is as they made it, and one nobody is heard in has no span.
    let mut edited = script();
    (edited.lines[2].start_ms, edited.lines[2].end_ms) = (8_100, 9_200);
    assert_eq!(spans(&guessed(&edited, &turns))[2], (8_100, 9_200));
    assert_eq!(guessed(&edited, &turns[..1]), vec![(named("1"), 1_000, 3_100)]);
    // Two lines of one character that meet half way: each has the turns in it.
    let mut met = script();
    met.lines.remove(0);
    (met.lines[0].end_ms, met.lines[1].start_ms) = (6_000, 6_000);
    assert_eq!(spans(&guessed(&met, &[turn(1, 2_500, 5_400), turn(1, 6_700, 9_000)])), [(2_500, 5_400), (6_700, 9_000)]);
}

/// Saul at 1:16, 25 Dec: the host's line of Clifford ends 0.4 s after the last word, not a second, and that word was in
/// Saul's turn of voice. Only Saul's next line had it, so it was heard with Clifford dubbed.
#[test]
fn an_old_lines_last_words_in_the_next_ones_turn_stay_its_own() {
    let line = |id: &str, ch: &str, s: u64, e: u64| Line { id: named(id), character: Some(named(ch)), start_ms: s, end_ms: e, text: "x".into() };
    // v talks to 4 s and from 7.3 s, b from 4 to 7.1 s. b's turn ends at 5 s: one of v goes on over the rest.
    let mut s = script();
    s.lines = vec![line("1", "v", 500, 5_000), line("2", "b", 3_500, 7_500), line("3", "v", 6_600, 11_000)];
    let turns = [turn(0, 1_500, 10_000), turn(1, 4_000, 5_000)];
    let was = heard(&s, &guessed(&s, &turns), &turns);
    assert_eq!(spans(&was)[1], (3_950, 6_500), "without it the last words are only in the next line");
    let got = with_missed_ends(&s, &was, &turns);
    assert_eq!(spans(&got)[1], (3_950, 7_500));
    assert_eq!((&got[0], &got[2]), (&was[0], &was[2]), "the others are as they were");
    // Regenerate, Voices saves it so.
    struct Found(Vec<Turn>);
    impl Speakers for Found {
        fn turns(&self, _: &Path, _: Progress) -> io::Result<Vec<Turn>> { Ok(self.0.clone()) }
        fn print(&self, _: &Path, _: &[(u64, u64)]) -> io::Result<Vec<f32>> { unreachable!() }
    }
    let dir = temp("missed-end");
    hear(&Disk(dir.clone()), &Ffmpeg::default(), &Found(turns.to_vec()), "p", &s, &mut |_| true).unwrap();
    assert_eq!(load(&Disk(dir), "p"), got);

    // Its own turn reaches its words: nothing was missed.
    let heard_to_the_end = [turn(0, 1_500, 10_000), turn(1, 4_000, 6_200)];
    let was = heard(&s, &guessed(&s, &heard_to_the_end), &heard_to_the_end);
    assert_eq!(with_missed_ends(&s, &was, &heard_to_the_end), was);
    // The next voice starts after its turn, as one that answers does.
    let answered = [turn(0, 1_500, 4_000), turn(1, 4_000, 5_000), turn(0, 6_600, 10_000)];
    let was = heard(&s, &guessed(&s, &answered), &answered);
    assert_eq!(with_missed_ends(&s, &was, &answered), was);
}

/// Saul, 25 Dec, tried and taken back: spans that also went out to their lines' starts reached into the line before, and
/// Kevin was heard under "It's defamation!".
#[test]
fn an_old_lines_start_never_goes_into_the_line_before() {
    let line = |id: &str, ch: &str, s: u64, e: u64| Line { id: named(id), character: Some(named(ch)), start_ms: s, end_ms: e, text: "x".into() };
    // v's turn goes on over b's first words, and b's own begins 1 s after the line without its room does.
    let mut s = script();
    s.lines = vec![line("1", "v", 500, 5_000), line("2", "b", 3_500, 9_000)];
    let turns = [turn(0, 1_500, 5_400), turn(1, 5_500, 8_000)];
    let got = with_missed_ends(&s, &heard(&s, &guessed(&s, &turns), &turns), &turns);
    assert_eq!(spans(&got)[1], (4_500, 8_050));
}

/// Saul, 25 Dec: "None of that is true", said over the middle of someone's long line, was taken for theirs.
#[test]
fn a_few_words_over_a_long_line_are_whose_voice_it_is() {
    let mut s = script();
    s.lines[2].character = Some(named("v"));
    // b talks from 2.5 to 7 s, v over them from 4.4 s; v's own words are timed from 5 s.
    let said = vec![(named("1"), 1_000, 2_000), (named("2"), 2_500, 7_000), (named("3"), 5_000, 5_500)];
    let got = heard(&s, &said, &[turn(0, 950, 2_050), turn(1, 2_400, 7_000), turn(0, 4_400, 5_500)]);
    assert_eq!(spans(&got)[2], (4_350, 5_550));
}
