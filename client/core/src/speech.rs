//! The speech model (downloaded once) and finding lines in a project's video.

use crate::detect;
use crate::original;
use crate::ports::{Clock, Downloader, Media, ProjectStore, Speakers, SpeechToText};
use crate::project::{Project, ProjectState};
use crate::script::Script;
use std::io;
use std::path::{Path, PathBuf};

/// One file of the speech model, kept at `path` inside the models folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ModelFile {
    pub path: &'static str,
    pub url: &'static str,
    pub bytes: u64,
    /// Set when `url` is an archive that holds `path`.
    pub archive: bool,
}

/// Whisper large-v3-turbo (Jakub picked the accurate one), pyannote segmentation and a CAM++ voice print.
pub const MODEL: [ModelFile; 3] = [
    ModelFile {
        path: "ggml-large-v3-turbo-q5_0.bin",
        url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
        bytes: 574_041_195,
        archive: false,
    },
    ModelFile {
        path: "sherpa-onnx-pyannote-segmentation-3-0/model.onnx",
        url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2",
        bytes: 6_958_444,
        archive: true,
    },
    ModelFile {
        path: "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
        url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
        bytes: 29_596_979,
        archive: false,
    },
];

/// Splitting the original voices (DUB-56): UVR MDX-Net takes the voices from the music, MossFormer2 (exported by
/// tools/export-mossformer2.py, kept on this repo's `models` release) takes two people talking at once apart.
/// They download with the chosen model; finding lines doesn't need them.
pub const SPLIT: [ModelFile; 2] = [
    ModelFile {
        path: "UVR_MDXNET_9482.onnx",
        url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/source-separation-models/UVR_MDXNET_9482.onnx",
        bytes: 29_704_738,
        archive: false,
    },
    ModelFile {
        path: "mossformer2_ss_16k.onnx",
        url: "https://github.com/TheZlodziej/letsdubit/releases/download/models/mossformer2_ss_16k.onnx",
        bytes: 232_495_744,
        archive: false,
    },
];

/// A speech-to-text model to choose from (Jakub, 16 Dec: "multiple model choices with short description").
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SttModel {
    pub id: &'static str,
    pub name: &'static str,
    pub about: &'static str,
    pub file: ModelFile,
}

/// The Whisper models offered, best first. The first is used until another is chosen.
pub const STT: [SttModel; 3] = [
    SttModel {
        id: "large-v3-turbo",
        name: "Whisper Large v3 Turbo",
        about: "The most accurate, in about 100 languages. The slowest to find lines.",
        file: MODEL[0],
    },
    SttModel {
        id: "small",
        name: "Whisper Small",
        about: "About three times quicker. Makes more mistakes with names, accents and quiet speech.",
        file: ModelFile {
            path: "ggml-small-q5_1.bin",
            url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin",
            bytes: 190_085_487,
            archive: false,
        },
    },
    SttModel {
        id: "base",
        name: "Whisper Base",
        about: "The quickest and smallest. Fine for clear English; often wrong otherwise.",
        file: ModelFile {
            path: "ggml-base-q5_1.bin",
            url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin",
            bytes: 59_707_625,
            archive: false,
        },
    },
];

/// Telling the voices apart: the same for every speech-to-text model.
const VOICE_FILES: [ModelFile; 2] = [MODEL[1], MODEL[2]];
/// Models added from a file are copied here, and their ids start with this.
const OWN: &str = "own";
const OWN_ID: &str = "own:";
/// The chosen model's id.
const CHOSEN: &str = "chosen.txt";

/// A model as Settings lists it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
    pub about: String,
    /// Its file's size.
    pub bytes: u64,
    /// Its file is here (the voice files may still be missing).
    pub ready: bool,
    /// Added from a file.
    pub own: bool,
}

/// The models offered, then the ones added from files.
pub fn models(dir: &Path) -> Vec<ModelInfo> {
    let mut all: Vec<ModelInfo> = STT
        .iter()
        .map(|m| ModelInfo {
            id: m.id.into(),
            name: m.name.into(),
            about: m.about.into(),
            bytes: m.file.bytes,
            ready: dir.join(m.file.path).is_file(),
            own: false,
        })
        .collect();
    let mut own: Vec<ModelInfo> = std::fs::read_dir(dir.join(OWN))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "bin"))
        .map(|e| {
            let stem = e.path().file_stem().unwrap_or_default().to_string_lossy().into_owned();
            ModelInfo {
                id: format!("{OWN_ID}{stem}"),
                name: stem,
                about: "Added from a file.".into(),
                bytes: e.metadata().map(|m| m.len()).unwrap_or(0),
                ready: true,
                own: true,
            }
        })
        .collect();
    own.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    all.extend(own);
    all
}

/// The id of the model new projects use: the one chosen while it's still offered, else one that's
/// here. None until there's one: nothing is picked for you (Jakub, 16 Dec: "Do not suggest any models").
pub fn chosen(dir: &Path) -> Option<String> {
    let id = std::fs::read_to_string(dir.join(CHOSEN)).unwrap_or_default().trim().to_string();
    let all = models(dir);
    if all.iter().any(|m| m.id == id) {
        return Some(id);
    }
    all.into_iter().find(|m| m.ready).map(|m| m.id)
}

/// New projects can be made: a model is chosen, and it, the voice files and the voice split files are here
/// (Jakub, 20 Dec 17:55: the voice split "should also be required ... as well as lines recognition").
pub fn ready(dir: &Path) -> bool {
    chosen(dir).is_some() && missing(dir).is_empty()
}

/// What the voice split files are called where a model is named (downloaded and removed on their own).
pub const SPLIT_ID: &str = "voice-split";

/// The size of the voice split files.
pub fn split_total() -> u64 {
    SPLIT.iter().map(|f| f.bytes).sum()
}

/// Removes the voice split files (with a stopped download of them), so they can be downloaded again.
pub fn remove_split(dir: &Path) -> io::Result<()> {
    SPLIT.iter().try_for_each(|f| remove_file(dir, f))
}

/// Downloads the voice split files that aren't here yet, like `download_model`.
pub fn download_split(dl: &impl Downloader, dir: &Path, progress: &mut dyn FnMut(u8) -> bool) -> io::Result<()> {
    download(dl, dir, SPLIT.into_iter().filter(|f| !dir.join(f.path).is_file()).collect(), progress)
}

/// Export can split the original voices (DUB-56): both split files and the voice print file are here.
pub fn split_ready(dir: &Path) -> bool {
    SPLIT.iter().chain(&[MODEL[2]]).all(|f| dir.join(f.path).is_file())
}

/// What is left to download of the voice split files.
pub fn split_bytes(dir: &Path) -> u64 {
    SPLIT.iter().filter(|f| !dir.join(f.path).is_file()).map(|f| f.bytes).sum()
}

/// Makes `id` the model new projects use.
pub fn choose(dir: &Path, id: &str) -> io::Result<()> {
    if !models(dir).iter().any(|m| m.id == id) {
        return Err(io::Error::new(io::ErrorKind::NotFound, format!("There's no model called {id}")));
    }
    std::fs::create_dir_all(dir)?;
    std::fs::write(dir.join(CHOSEN), id)
}

/// Copies a Whisper model file (ggml, as whisper.cpp uses) into the models folder and returns its id.
pub fn add_own(dir: &Path, file: &Path) -> io::Result<String> {
    let mut magic = [0u8; 4];
    std::io::Read::read_exact(&mut std::fs::File::open(file)?, &mut magic)
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "That file is too short to be a model"))?;
    // ggml files start with "ggml" as a little-endian number.
    if &magic != b"lmgg" {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "That isn't a Whisper model for whisper.cpp (a ggml .bin file)"));
    }
    let stem = file.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    std::fs::create_dir_all(dir.join(OWN))?;
    let part = dir.join(OWN).join(format!("{stem}.bin.part"));
    std::fs::copy(file, &part)?;
    std::fs::rename(&part, dir.join(OWN).join(format!("{stem}.bin")))?;
    Ok(format!("{OWN_ID}{stem}"))
}

/// The speech-to-text file of model `id`.
fn stt_path(dir: &Path, id: &str) -> PathBuf {
    match id.strip_prefix(OWN_ID) {
        Some(stem) => dir.join(OWN).join(format!("{stem}.bin")),
        None => dir.join(STT.iter().find(|m| m.id == id).unwrap_or(&STT[0]).file.path),
    }
}

/// What the chosen model needs: its file (unless added from a file) and the voice files.
fn needed(dir: &Path) -> Vec<ModelFile> {
    let id = chosen(dir).unwrap_or_default();
    STT.iter().filter(|m| m.id == id).map(|m| m.file).chain(VOICE_FILES).collect()
}

/// The size of the chosen model with the voice files.
pub fn model_bytes(dir: &Path) -> u64 {
    let id = chosen(dir).unwrap_or_default();
    let stt = models(dir).into_iter().find(|m| m.id == id).map_or(0, |m| m.bytes);
    stt + VOICE_FILES.iter().map(|f| f.bytes).sum::<u64>()
}

/// The files of the chosen model not yet in `dir` (only the voice files while none is chosen), then the voice
/// split files not yet there (DUB-56).
pub fn missing(dir: &Path) -> Vec<ModelFile> {
    needed(dir).into_iter().chain(SPLIT).filter(|f| !dir.join(f.path).is_file()).collect()
}

/// Downloads whatever the chosen model is missing. `progress` gets 0–100 over all of it; a file
/// only lands under its name once it's whole, so a stopped download starts again.
pub fn download_model(dl: &impl Downloader, dir: &Path, progress: &mut dyn FnMut(u8) -> bool) -> io::Result<()> {
    if chosen(dir).is_none() {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "Pick a model first"));
    }
    download(dl, dir, missing(dir), progress)
}

fn download(dl: &impl Downloader, dir: &Path, todo: Vec<ModelFile>, progress: &mut dyn FnMut(u8) -> bool) -> io::Result<()> {
    let total: u64 = todo.iter().map(|f| f.bytes).sum::<u64>().max(1);
    let mut before = 0;
    for f in todo {
        let out = dir.join(f.path);
        let part = dir.join(format!("{}.part", f.url.rsplit('/').next().unwrap_or("download")));
        std::fs::create_dir_all(out.parent().unwrap_or(dir))?;
        dl.fetch(f.url, &part, &mut |done, _| progress(((before + done.min(f.bytes)) * 100 / total) as u8))?;
        if f.archive {
            dl.unpack(&part, dir)?;
            let _ = std::fs::remove_file(&part);
            if !out.is_file() {
                return Err(io::Error::new(io::ErrorKind::InvalidData, format!("{} was not in the download", f.path)));
            }
        } else {
            std::fs::rename(&part, &out)?;
        }
        before += f.bytes;
    }
    progress(100);
    Ok(())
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

/// Removes model `id` (with a stopped download of it), so it can be downloaded again. The voice
/// files go too once no model is left. The voice split files have their own Remove. Other files in `dir` stay.
pub fn remove_model(dir: &Path, id: &str) -> io::Result<()> {
    match STT.iter().find(|m| m.id == id) {
        Some(m) => remove_file(dir, &m.file)?,
        None if id.starts_with(OWN_ID) => match std::fs::remove_file(stt_path(dir, id)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
            _ => {}
        },
        None => return Err(io::Error::new(io::ErrorKind::NotFound, format!("There's no model called {id}"))),
    }
    if !models(dir).iter().any(|m| m.ready) {
        for f in VOICE_FILES {
            remove_file(dir, &f)?;
        }
    }
    Ok(())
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
/// `Unfinished` (Retry makes it again).
pub fn find_and_save(
    store: &impl ProjectStore,
    media: &impl Media,
    stt: &impl SpeechToText,
    voices: &impl Speakers,
    clock: &impl Clock,
    models: &Path,
    mut p: Project,
    hints: &Hints,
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
    let found = find(store, media, stt, voices, &p.id, length, hints, progress)
        .and_then(|s| store.save_script(&p.id, &s).map_err(DetectError::Io));
    p.state = if found.is_ok() { ProjectState::Ready } else { ProjectState::Unfinished };
    p.edited_ms = clock.now_ms();
    store.save(&p).map_err(DetectError::Io)?;
    found.map(|_| p)
}

fn find(
    store: &impl ProjectStore,
    media: &impl Media,
    stt: &impl SpeechToText,
    voices: &impl Speakers,
    id: &str,
    length: u64,
    hints: &Hints,
    progress: &mut dyn FnMut(Step, u8) -> bool,
) -> Result<Script, DetectError> {
    if !progress(Step::Sound, 0) {
        return Err(DetectError::Stopped);
    }
    let wav: PathBuf = store.cache_path(id, "speech.wav");
    if !wav.exists() {
        media.speech(&store.proxy_path(id), &wav).map_err(DetectError::Io)?;
    }
    let words = stt.words(&wav, hints.language.as_deref(), &mut |n| progress(Step::Words, n)).map_err(stopped)?;
    let turns = voices.turns(&wav, hints.characters, &mut |n| progress(Step::Voices, n)).map_err(stopped)?;
    if !progress(Step::Group, 0) {
        return Err(DetectError::Stopped);
    }
    // Laughs and sighs Whisper wrote down become lines of their own (DUB-30).
    let (words, sounds) = detect::split_sounds(&words);
    let found = detect::script(&words, &turns, &sounds, length);
    // Where each line is spoken, before it's made longer: Export cuts only that from the original voices (DUB-56).
    std::fs::write(store.cache_path(id, original::SPEECH_FILE), original::to_text(&original::found(&found))).map_err(DetectError::Io)?;
    let s = detect::pad(found, length);
    progress(Step::Group, 100);
    Ok(s)
}

/// The paths the adapters need, inside the models folder.
pub fn whisper_model(models: &Path) -> PathBuf {
    stt_path(models, &chosen(models).unwrap_or_default())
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
    struct Never;
    impl Downloader for Never {
        fn fetch(&self, _: &str, _: &Path, _: &mut dyn FnMut(u64, u64) -> bool) -> io::Result<()> {
            panic!("nothing should download")
        }
        fn unpack(&self, _: &Path, _: &Path) -> io::Result<()> {
            panic!("nothing should unpack")
        }
    }
    fn put(dir: &Path, f: &ModelFile) {
        std::fs::create_dir_all(dir.join(f.path).parent().unwrap()).unwrap();
        std::fs::write(dir.join(f.path), b"x").unwrap();
    }

    /// Jakub, 16 Dec: "You should be able to remove downloaded model from settings".
    #[test]
    fn removing_the_model_takes_its_files_and_folder_and_leaves_the_rest() {
        let dir = temp("remove");
        for f in MODEL.into_iter().chain(SPLIT) {
            put(&dir, &f);
        }
        std::fs::write(dir.join("ggml-large-v3-turbo-q5_0.bin.part"), b"x").unwrap();
        std::fs::write(dir.join("keep.txt"), b"x").unwrap();
        assert!(missing(&dir).is_empty());
        remove_model(&dir, "large-v3-turbo").unwrap();
        assert!(!ready(&dir));
        assert!(MODEL.iter().all(|f| !dir.join(f.path).exists()));
        // The voice split files are removed on their own (Jakub, 20 Dec 17:55: "there is no option to remove it").
        assert!(SPLIT.iter().all(|f| dir.join(f.path).exists()));
        std::fs::write(dir.join("mossformer2_ss_16k.onnx.part"), b"x").unwrap();
        remove_split(&dir).unwrap();
        assert!(SPLIT.iter().all(|f| !dir.join(f.path).exists()) && !dir.join("mossformer2_ss_16k.onnx.part").exists());
        remove_split(&dir).unwrap();
        assert!(!dir.join("sherpa-onnx-pyannote-segmentation-3-0").exists());
        assert!(!dir.join("ggml-large-v3-turbo-q5_0.bin.part").exists());
        assert!(dir.join("keep.txt").exists());
        remove_model(&dir, "large-v3-turbo").unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Jakub, 16 Dec: "multiple model choices with short description?? option to load your own??"
    #[test]
    fn a_chosen_model_is_used_and_needs_only_its_own_file() {
        let dir = temp("choose");
        assert_eq!(models(&dir).iter().map(|m| m.name.as_str()).collect::<Vec<_>>(), ["Whisper Large v3 Turbo", "Whisper Small", "Whisper Base"]);
        assert!(models(&dir).iter().all(|m| !m.about.is_empty() && m.bytes > 0 && !m.ready));
        // Nothing is picked for you while no model is here.
        assert_eq!(chosen(&dir), None);
        assert!(!ready(&dir));
        assert!(download_model(&Never, &dir, &mut |_| true).is_err());
        for f in MODEL.into_iter().chain(SPLIT) {
            put(&dir, &f);
        }
        assert_eq!(chosen(&dir).as_deref(), Some("large-v3-turbo"));
        assert!(ready(&dir));
        choose(&dir, "base").unwrap();
        assert_eq!(chosen(&dir).as_deref(), Some("base"));
        assert!(!ready(&dir));
        assert_eq!(missing(&dir).iter().map(|f| f.path).collect::<Vec<_>>(), ["ggml-base-q5_1.bin"]);
        assert_eq!(whisper_model(&dir), dir.join("ggml-base-q5_1.bin"));
        assert!(choose(&dir, "huge").is_err());
        // Removing one model keeps the voice files while another is here.
        put(&dir, &STT[2].file);
        remove_model(&dir, "large-v3-turbo").unwrap();
        assert!(ready(&dir));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// DUB-56: the voice split files download with the model. Jakub, 20 Dec 17:55: "It should also be required to
    /// download it and it shouldn't be optional (as well as lines recognition) when first creating project".
    #[test]
    fn a_project_cannot_be_made_without_the_voice_split_files() {
        let dir = temp("split-files");
        for f in MODEL {
            put(&dir, &f);
        }
        assert!(!ready(&dir) && !split_ready(&dir));
        assert_eq!(split_total(), SPLIT[0].bytes + SPLIT[1].bytes);
        assert_eq!(split_bytes(&dir), SPLIT[0].bytes + SPLIT[1].bytes);
        assert_eq!(missing(&dir), SPLIT.to_vec());
        put(&dir, &SPLIT[0]);
        assert_eq!((split_ready(&dir), split_bytes(&dir)), (false, SPLIT[1].bytes));
        put(&dir, &SPLIT[1]);
        assert!(split_ready(&dir) && missing(&dir).is_empty() && ready(&dir));
        assert_eq!((uvr_model(&dir), speakers_model(&dir)), (dir.join("UVR_MDXNET_9482.onnx"), dir.join("mossformer2_ss_16k.onnx")));
        // The voice prints come from the lines model's voice file.
        std::fs::remove_file(dir.join(MODEL[2].path)).unwrap();
        assert!(!split_ready(&dir));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn your_own_model_file_is_copied_in_listed_and_can_be_removed() {
        let dir = temp("own");
        let src = dir.join("src");
        std::fs::create_dir_all(&src).unwrap();
        std::fs::write(src.join("notes.bin"), b"hello there").unwrap();
        assert!(add_own(&dir, &src.join("notes.bin")).is_err());
        std::fs::write(src.join("my-polish.bin"), b"lmgg and the rest").unwrap();
        let id = add_own(&dir, &src.join("my-polish.bin")).unwrap();
        assert_eq!(id, "own:my-polish");
        let own = models(&dir).into_iter().find(|m| m.own).unwrap();
        assert_eq!((own.name.as_str(), own.ready, own.bytes), ("my-polish", true, 17));
        choose(&dir, &id).unwrap();
        assert_eq!(whisper_model(&dir), dir.join("own").join("my-polish.bin"));
        // Only the voice files are needed, and the voice split files (DUB-56).
        assert_eq!(missing(&dir).len(), 4);
        remove_model(&dir, &id).unwrap();
        assert!(!models(&dir).iter().any(|m| m.own));
        assert_eq!(chosen(&dir), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
