//! The speech model (downloaded once) and finding lines in a project's video.

use crate::detect::{self, Rules};
use crate::original;
use crate::ports::{Clock, Downloader, Media, ProjectStore, Random, Speakers, SpeechToText};
use crate::project::{Project, ProjectState, Then};
use crate::script::Script;
use crate::wav::{encode_mono16, read_mono16};
use std::io::{self, Read};
use std::path::{Path, PathBuf};

/// One file of the speech model, kept at `path` inside the models folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ModelFile {
    pub path: &'static str,
    /// On this repo's `models` release: the app downloads every file from there and nowhere else (Jakub, 20 Dec
    /// 18:38: "I want all the models in our repo so it's self contained").
    pub url: &'static str,
    /// Where others publish it, for the Publish models workflow to copy it from ("" when nobody does).
    pub source: &'static str,
    pub bytes: u64,
    /// The size of `path` itself: an archive's own is smaller than `bytes`.
    pub size: u64,
    /// Of `path`, to tell a damaged one (DUB-145).
    pub sha256: &'static str,
    /// Set when `url` is an archive that holds `path`.
    pub archive: bool,
}

/// Whisper large-v3-turbo (Jakub picked the accurate one), pyannote segmentation and a CAM++ voice print.
pub const MODEL: [ModelFile; 3] = [
    ModelFile {
        path: "ggml-large-v3-turbo-q5_0.bin",
        url: "https://github.com/TheZlodziej/letsdubit/releases/download/models/ggml-large-v3-turbo-q5_0.bin",
        source: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
        bytes: 574_041_195,
        size: 574_041_195,
        sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
        archive: false,
    },
    ModelFile {
        path: "sherpa-onnx-pyannote-segmentation-3-0/model.onnx",
        url: "https://github.com/TheZlodziej/letsdubit/releases/download/models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2",
        source: "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2",
        bytes: 6_958_444,
        size: 5_992_913,
        sha256: "220ad67ca923bef2fa91f2390c786097bf305bceb5e261d4af67b38e938e1079",
        archive: true,
    },
    ModelFile {
        path: "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
        url: "https://github.com/TheZlodziej/letsdubit/releases/download/models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
        source: "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
        bytes: 29_596_979,
        size: 29_596_979,
        sha256: "98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5",
        archive: false,
    },
];

/// Splitting the original voices (DUB-56): UVR MDX-Net takes the voices from the music, MossFormer2 (exported by
/// tools/export-mossformer2.py) takes two people talking at once apart.
pub const SPLIT: [ModelFile; 2] = [
    ModelFile {
        path: "UVR-MDX-NET-Voc_FT.onnx",
        url: "https://github.com/TheZlodziej/letsdubit/releases/download/models/UVR-MDX-NET-Voc_FT.onnx",
        source: "https://github.com/k2-fsa/sherpa-onnx/releases/download/source-separation-models/UVR-MDX-NET-Voc_FT.onnx",
        bytes: 66_762_795,
        size: 66_762_795,
        sha256: "e411182ce2c53541fefdcc99a8f46f2fe03978eb22038b9497c1d9d95a00fad4",
        archive: false,
    },
    ModelFile {
        path: "mossformer2_ss_16k.onnx",
        url: "https://github.com/TheZlodziej/letsdubit/releases/download/models/mossformer2_ss_16k.onnx",
        source: "",
        bytes: 232_495_744,
        size: 232_495_744,
        sha256: "896c3b38829793c7986b6a8eccfc224de6f4839318233dd919c1e13a6a4d6ac5",
        archive: false,
    },
];

/// Every file: the lines recognition model, then the voice split model. One Download gets them all and one Remove
/// takes them away (Jakub, 20 Dec 18:12: "we should allow only the largest model ... we just press download and it
/// should download all of them").
fn files() -> impl Iterator<Item = ModelFile> {
    MODEL.into_iter().chain(SPLIT)
}

/// The size of all the model files.
pub fn model_bytes() -> u64 {
    files().map(|f| f.bytes).sum()
}

/// New projects can be made: every model file is here (Jakub, 20 Dec 17:55: the voice split "should also be
/// required ... as well as lines recognition").
pub fn ready(dir: &Path) -> bool {
    missing(dir).is_empty()
}

/// Export can split the original voices (DUB-56): both split files and the voice print file are here.
pub fn split_ready(dir: &Path) -> bool {
    SPLIT.iter().chain(&[MODEL[2]]).all(|f| is_here(dir, f))
}

/// One cut short by a crash isn't.
fn is_here(dir: &Path, f: &ModelFile) -> bool {
    std::fs::metadata(dir.join(f.path)).is_ok_and(|m| m.is_file() && m.len() == f.size)
}

/// The files found whole since the app started, as they were then.
static WHOLE: std::sync::Mutex<Vec<(PathBuf, std::time::SystemTime)>> = std::sync::Mutex::new(Vec::new());

/// Reads every model file through before it's used: a damaged one closes the app (DUB-145). It's deleted, so it's
/// `missing` and can be downloaded again. Takes a few seconds the first time (run it off the UI). False when one was damaged.
pub fn check_models(dir: &Path) -> bool {
    std::thread::scope(|s| {
        let all: Vec<_> = files().map(|f| s.spawn(move || check_file(&dir.join(f.path), f.sha256))).collect();
        // Every one is waited for.
        all.into_iter().map(|t| t.join().unwrap_or(false)).filter(|whole| !whole).count() == 0
    })
}

fn check_file(path: &Path, sha256: &str) -> bool {
    // One that isn't here is missing, not damaged.
    let Ok(at) = std::fs::metadata(path).and_then(|m| m.modified()) else { return true };
    let known = (path.to_path_buf(), at);
    let whole = || WHOLE.lock().unwrap_or_else(|e| e.into_inner());
    if whole().contains(&known) {
        return true;
    }
    if sha256_of(path).is_ok_and(|is| is == sha256) {
        whole().push(known);
        return true;
    }
    let _ = std::fs::remove_file(path);
    false
}

fn sha256_of(path: &Path) -> io::Result<String> {
    let mut file = std::fs::File::open(path)?;
    let (mut hash, mut buf) = (letsdubit_protocol::Sha256::default(), vec![0; 1 << 20]);
    loop {
        match file.read(&mut buf)? {
            0 => return Ok(hash.finish().iter().map(|b| format!("{b:02x}")).collect()),
            n => hash.update(&buf[..n]),
        }
    }
}

/// The model files not yet in `dir`, largest first: the order they're listed in and their downloads start in
/// (Jakub, 20 Dec 20:19: "they should be also downloaded in the same order they are displayed").
pub fn missing(dir: &Path) -> Vec<ModelFile> {
    let mut all: Vec<ModelFile> = files().filter(|f| !is_here(dir, f)).collect();
    all.sort_by(|a, b| b.bytes.cmp(&a.bytes));
    all
}


fn download_file(dl: &impl Downloader, dir: &Path, f: &ModelFile, progress: &mut dyn FnMut(u64) -> bool) -> io::Result<()> {
    let out = dir.join(f.path);
    let part = dir.join(format!("{}.part", f.url.rsplit('/').next().unwrap_or("download")));
    std::fs::create_dir_all(out.parent().unwrap_or(dir))?;
    // The last byte is only counted once the file is under its name.
    dl.fetch(f.url, &part, &mut |done, _| progress(done.min(f.bytes - 1)))?;
    if f.archive {
        dl.unpack(&part, dir)?;
        let _ = std::fs::remove_file(&part);
        if !out.is_file() {
            return Err(io::Error::new(io::ErrorKind::InvalidData, format!("{} was not in the download", f.path)));
        }
    } else {
        std::fs::rename(&part, &out)?;
    }
    progress(f.bytes);
    Ok(())
}

/// Downloads the model files that are missing, all at the same time (Jakub, 20 Dec 20:19: "why arent they
/// downloading asynchronously???"), started largest first. `progress(path, done)` gets how many bytes of that file
/// are here, and returns `false` to stop them all. A file only lands under its name once it's whole, so a stopped
/// download of it starts again; one file failing stops the others, and what went wrong with it is returned.
pub fn download_model(dl: &(impl Downloader + Sync), dir: &Path, progress: &(dyn Fn(&str, u64) -> bool + Sync)) -> io::Result<()> {
    let stop = std::sync::atomic::AtomicBool::new(false);
    let results: Vec<io::Result<()>> = std::thread::scope(|s| {
        let running: Vec<_> = missing(dir)
            .into_iter()
            .map(|f| {
                let stop = &stop;
                s.spawn(move || {
                    let r = download_file(dl, dir, &f, &mut |done| progress(f.path, done) && !stop.load(std::sync::atomic::Ordering::Relaxed));
                    if r.is_err() {
                        stop.store(true, std::sync::atomic::Ordering::Relaxed);
                    }
                    r
                })
            })
            .collect();
        running.into_iter().map(|t| t.join().unwrap_or_else(|_| Err(io::Error::other("the download broke")))).collect()
    });
    // What went wrong, rather than the "stopped" of the files that were stopped because of it.
    let mut errors: Vec<io::Error> = results.into_iter().filter_map(Result::err).collect();
    errors.sort_by_key(|e| e.kind() == io::ErrorKind::Interrupted);
    errors.into_iter().next().map_or(Ok(()), Err)
}

fn remove_file(dir: &Path, f: &ModelFile) -> io::Result<()> {
    let path = dir.join(f.path);
    // An archive's file sits in a folder of its own, which goes with it.
    let gone = match (f.archive, path.parent()) {
        (true, Some(folder)) if folder != dir => std::fs::remove_dir_all(folder),
        _ => std::fs::remove_file(&path),
    };
    let _ = std::fs::remove_file(dir.join(format!("{}.part", f.url.rsplit('/').next().unwrap_or("download"))));
    match gone {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

/// Removes the model files (with a stopped download of them), so they can be downloaded again. Other files in
/// `dir` stay.
pub fn remove_model(dir: &Path) -> io::Result<()> {
    files().try_for_each(|f| remove_file(dir, &f))
}

/// What the host tells Find lines.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Hints {
    /// Exactly this many characters; `None` detects them.
    pub characters: Option<u32>,
    /// A language code like "en"; `None` detects it.
    pub language: Option<String>,
    /// Don't find lines: the project starts with none (Jakub, 16 Dec: "an option to skip automatic generation").
    pub skip: bool,
    /// The Advanced settings.
    pub changes: Changes,
}

/// What the host changed about how people and lines are found (DUB-142); `None` is the default.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Changes {
    /// How alike two voices of one person are, in percent.
    pub one_person: Option<u32>,
    pub person_ms: Option<u32>,
    pub pause_ms: Option<u32>,
    pub line_ms: Option<u32>,
    /// 0 is no limit.
    pub line_letters: Option<u32>,
}

impl Changes {
    pub fn rules(&self) -> Rules {
        let d = Rules::default();
        let ms = |changed: Option<u32>, default: u64| changed.map_or(default, u64::from);
        Rules {
            one_person: self.one_person.map_or(d.one_person, |n| n as f32 / 100.0),
            person_ms: ms(self.person_ms, d.person_ms),
            pause_ms: ms(self.pause_ms, d.pause_ms),
            line_ms: ms(self.line_ms, d.line_ms),
            line_letters: self.line_letters.map_or(d.line_letters, |n| Some(n as usize).filter(|&n| n > 0)),
        }
    }
}

/// The steps of Find lines, in order (canvas: Finding characters).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    Sound,
    Words,
    Voices,
    Group,
}

#[derive(Debug)]
pub enum DetectError {
    /// The playback copy isn't made yet.
    NotReady,
    /// The speech model isn't downloaded.
    NoModel,
    Stopped,
    Io(io::Error),
}

fn stopped(e: io::Error) -> DetectError {
    if e.kind() == io::ErrorKind::Interrupted { DetectError::Stopped } else { DetectError::Io(e) }
}

/// Runs right after the playback copy is made: finds the characters and lines
/// in the video and saves them. The project is `Finding` meanwhile and `Ready`
/// after, even when nobody speaks. If it fails or is stopped, the project is
/// `Unfinished` (Retry makes it again). `then` as in `finish_import`.
#[allow(clippy::too_many_arguments)]
pub fn find_and_save(
    store: &impl ProjectStore,
    media: &impl Media,
    stt: &impl SpeechToText,
    voices: &impl Speakers,
    clock: &impl Clock,
    random: &mut impl Random,
    models: &Path,
    mut p: Project,
    hints: &Hints,
    then: Then,
    progress: &mut dyn FnMut(Step, u8) -> bool,
) -> Result<Project, DetectError> {
    let length = match (p.state, p.length_ms) {
        (ProjectState::Ready, Some(l)) => l,
        _ => return Err(DetectError::NotReady),
    };
    if hints.skip {
        return Ok(p);
    }
    if !ready(models) {
        return Err(DetectError::NoModel);
    }
    p.state = ProjectState::Finding;
    store.save(&p).map_err(DetectError::Io)?;
    let found = find(store, media, stt, voices, random, &p, length, hints, progress).and_then(|(s, speech)| keep(store, &p.id, &s, &speech));
    p.state = if found.is_ok() { ProjectState::Ready } else { ProjectState::Unfinished };
    p.edited_ms = clock.now_ms();
    then.save(store, &p).map_err(DetectError::Io)?;
    found.map(|_| p)
}

/// Finds the characters and lines of a ready project again with `hints`, in place of the ones it has (DUB-102). They
/// and the hints are saved only once all of them are found: a failure or a stop leaves the project as it was, and so
/// does finding nobody (DUB-215).
#[allow(clippy::too_many_arguments)]
pub fn find_again(
    store: &impl ProjectStore,
    media: &impl Media,
    stt: &impl SpeechToText,
    voices: &impl Speakers,
    clock: &impl Clock,
    random: &mut impl Random,
    models: &Path,
    mut p: Project,
    hints: &Hints,
    progress: &mut dyn FnMut(Step, u8) -> bool,
) -> Result<Project, DetectError> {
    let length = match (p.state, p.length_ms) {
        (ProjectState::Ready, Some(l)) => l,
        _ => return Err(DetectError::NotReady),
    };
    if !ready(models) {
        return Err(DetectError::NoModel);
    }
    // From the video itself: older versions read the sound of some videos too early (DUB-122).
    for name in [original::SOUND16_FILE, crate::project::WAVEFORM_FILE] {
        let _ = std::fs::remove_file(store.cache_path(&p.id, name));
    }
    let (s, speech) = find(store, media, stt, voices, random, &p, length, hints, progress)?;
    if s.lines.is_empty() {
        return Ok(p);
    }
    keep(store, &p.id, &s, &speech)?;
    // The characters muted in Export are gone.
    p.muted = vec![];
    p.find = Some(hints.clone());
    p.edited_ms = clock.now_ms();
    store.save(&p).map_err(DetectError::Io)?;
    Ok(p)
}

/// Saves the lines, and where each is spoken: Export cuts only that from the original voices (DUB-56).
fn keep(store: &impl ProjectStore, id: &str, s: &Script, speech: &original::Speech) -> Result<(), DetectError> {
    std::fs::write(store.cache_path(id, original::SPEECH_FILE), original::heard_text(speech)).map_err(DetectError::Io)?;
    store.save_script(id, s).map_err(DetectError::Io)
}

/// How much of the video after the picked part speech-to-text hears too.
const PAST_END_MS: u64 = 2_000;

/// The sound with what comes after the picked part in the video: a word cut at its end was written down as another one
/// (DUB-215). None where nothing comes after it, as in a downloaded part. `to` is a file to write it to.
fn with_what_follows(media: &impl Media, p: &Project, wav: &Path, to: &Path) -> Option<PathBuf> {
    let end = p.clip.as_ref()?.parts.last()?.1;
    let until = (end + PAST_END_MS).min(media.length_ms(&p.video)?);
    if until <= end {
        return None;
    }
    media.speech_between(&p.video, end, until, to).ok()?;
    let (mut samples, rate) = read_mono16(wav).ok()?;
    let (after, after_rate) = read_mono16(to).ok()?;
    samples.extend(after);
    (rate == after_rate).then_some(())?;
    std::fs::write(to, encode_mono16(&samples, rate)).ok()?;
    Some(to.into())
}

#[allow(clippy::too_many_arguments)]
fn find(
    store: &impl ProjectStore,
    media: &impl Media,
    stt: &impl SpeechToText,
    voices: &impl Speakers,
    random: &mut impl Random,
    p: &Project,
    length: u64,
    hints: &Hints,
    progress: &mut dyn FnMut(Step, u8) -> bool,
) -> Result<(Script, original::Speech), DetectError> {
    let id = p.id.as_str();
    if !progress(Step::Sound, 0) {
        return Err(DetectError::Stopped);
    }
    let wav: PathBuf = store.cache_path(id, original::SOUND16_FILE);
    if !wav.exists() {
        media.speech(&store.proxy_path(id), &wav).map_err(DetectError::Io)?;
    }
    if !progress(Step::Sound, 100) {
        return Err(DetectError::Stopped);
    }
    // Nobody speaks in silence, and Whisper makes words up there (DUB-124: a video without sound).
    if crate::wav::is_silent(&wav) {
        progress(Step::Group, 100);
        return Ok(Default::default());
    }
    let longer = store.cache_path(id, "speech.longer.wav");
    let heard = with_what_follows(media, p, &wav, &longer);
    let words = stt.words(heard.as_deref().unwrap_or(&wav), hints.language.as_deref(), &mut |n| progress(Step::Words, n)).map_err(stopped);
    let _ = std::fs::remove_file(&longer);
    let words: Vec<_> = words?.into_iter().filter(|w| w.start_ms < length).collect();
    let voiced = voices.turns(&wav, &mut |n| progress(Step::Voices, n)).map_err(stopped)?;
    // Laughs and sighs Whisper wrote down become lines of their own (DUB-30).
    let (words, sounds) = detect::split_sounds(&words);
    // Who says what goes by the voice print of each sentence (DUB-133).
    let (count, rules) = (hints.characters.map(|n| n as usize), hints.changes.rules());
    let loudness = read_mono16(&wav).map(|(samples, rate)| detect::Loudness::of(&samples, rate)).unwrap_or_default();
    let words = detect::said(&words, &voiced, &loudness);
    let turns = detect::by_voice(voiced.clone(), &words, &sounds, count, &rules, &loudness, &mut |turns| voices.prints(&wav, turns, &mut |n| progress(Step::Group, n.min(99))).unwrap_or_default());
    if !progress(Step::Group, 99) {
        return Err(DetectError::Stopped);
    }
    let found = detect::script(&words, &turns, &voiced, &loudness, &sounds, length, &rules, random);
    // Where each line is spoken, before it's made longer.
    let speech = original::heard(&found, &original::found(&found), &voiced);
    let s = detect::pad(found, &speech, length);
    progress(Step::Group, 100);
    Ok((s, speech))
}

/// The paths the adapters need, inside the models folder.
pub fn whisper_model(models: &Path) -> PathBuf {
    models.join(MODEL[0].path)
}
pub fn segmentation_model(models: &Path) -> PathBuf {
    models.join(MODEL[1].path)
}
pub fn voice_model(models: &Path) -> PathBuf {
    models.join(MODEL[2].path)
}
pub fn uvr_model(models: &Path) -> PathBuf {
    models.join(SPLIT[0].path)
}
pub fn speakers_model(models: &Path) -> PathBuf {
    models.join(SPLIT[1].path)
}

#[cfg(test)]
mod model_tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("letsdubit-model-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }
    fn put(dir: &Path, f: &ModelFile) {
        std::fs::create_dir_all(dir.join(f.path).parent().unwrap()).unwrap();
        std::fs::File::create(dir.join(f.path)).unwrap().set_len(f.size).unwrap();
    }

    /// DUB-145: a damaged model closed the app. One cut short is missing at once; one with something else in it is
    /// found, and deleted, before it's used.
    #[test]
    fn a_damaged_model_is_missing_so_it_can_be_downloaded_again() {
        let dir = temp("damaged");
        for f in files() {
            put(&dir, &f);
        }
        std::fs::File::options().write(true).open(whisper_model(&dir)).unwrap().set_len(1000).unwrap();
        assert_eq!(missing(&dir), [MODEL[0]]);
        assert!(!split_ready(&temp("damaged-none")));

        let whole = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        let file = dir.join("abc");
        std::fs::write(&file, b"abc").unwrap();
        assert!(check_file(&file, whole) && check_file(&file, whole) && file.exists());
        std::fs::write(&file, b"abd").unwrap();
        std::fs::File::options().write(true).open(&file).unwrap().set_modified(std::time::UNIX_EPOCH).unwrap();
        assert!(!check_file(&file, whole), "changed since it was checked");
        assert!(!file.exists() && check_file(&file, whole), "gone is missing, not damaged");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Jakub, 16 Dec: "You should be able to remove downloaded model from settings". 20 Dec 18:12: one Remove for
    /// all of them.
    #[test]
    fn removing_the_models_takes_every_file_and_folder_and_leaves_the_rest() {
        let dir = temp("remove");
        for f in MODEL.into_iter().chain(SPLIT) {
            put(&dir, &f);
        }
        for part in ["ggml-large-v3-turbo-q5_0.bin.part", "mossformer2_ss_16k.onnx.part", "keep.txt"] {
            std::fs::write(dir.join(part), b"x").unwrap();
        }
        assert!(missing(&dir).is_empty() && ready(&dir));
        remove_model(&dir).unwrap();
        assert!(!ready(&dir));
        assert!(MODEL.iter().chain(&SPLIT).all(|f| !dir.join(f.path).exists()));
        assert!(!dir.join("sherpa-onnx-pyannote-segmentation-3-0").exists());
        assert!(!dir.join("ggml-large-v3-turbo-q5_0.bin.part").exists() && !dir.join("mossformer2_ss_16k.onnx.part").exists());
        assert!(dir.join("keep.txt").exists());
        remove_model(&dir).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Jakub, 20 Dec 18:12: "I think we should allow only the largest model tbh. The other ones makes no sense".
    #[test]
    fn there_is_one_lines_model_the_largest_and_nothing_to_choose() {
        let dir = temp("one");
        assert_eq!(whisper_model(&dir), dir.join("ggml-large-v3-turbo-q5_0.bin"));
        // Largest first, as they're listed (Jakub, 20 Dec 20:19: "downloaded in the same order they are displayed").
        assert_eq!(missing(&dir).iter().map(|f| f.path).collect::<Vec<_>>(), [
            "ggml-large-v3-turbo-q5_0.bin",
            "mossformer2_ss_16k.onnx",
            "UVR-MDX-NET-Voc_FT.onnx",
            "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
            "sherpa-onnx-pyannote-segmentation-3-0/model.onnx",
        ]);
        assert_eq!(model_bytes(), 574_041_195 + 6_958_444 + 29_596_979 + 66_762_795 + 232_495_744);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// DUB-56. Jakub, 20 Dec 17:55: "It should also be required to download it and it shouldn't be optional (as
    /// well as lines recognition) when first creating project".
    #[test]
    fn a_project_cannot_be_made_without_the_voice_split_files() {
        let dir = temp("split-files");
        for f in MODEL {
            put(&dir, &f);
        }
        assert!(!ready(&dir) && !split_ready(&dir));
        assert_eq!(missing(&dir), [SPLIT[1], SPLIT[0]]);
        put(&dir, &SPLIT[0]);
        assert!(!split_ready(&dir));
        put(&dir, &SPLIT[1]);
        assert!(split_ready(&dir) && missing(&dir).is_empty() && ready(&dir));
        assert_eq!((uvr_model(&dir), speakers_model(&dir)), (dir.join("UVR-MDX-NET-Voc_FT.onnx"), dir.join("mossformer2_ss_16k.onnx")));
        // The voice prints come from the lines model's voice file.
        std::fs::remove_file(dir.join(MODEL[2].path)).unwrap();
        assert!(!split_ready(&dir));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
